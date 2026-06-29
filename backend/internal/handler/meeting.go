package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
	"github.com/nexusos/backend/internal/transcribe"
)

func (h *Handler) ListMeetings() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		status := r.URL.Query().Get("status")

		query := `SELECT m.*,
		          (SELECT count(*) FROM meeting_participants mp WHERE mp.meeting_id = m.id) AS participant_count
		          FROM meetings m
		          WHERE m.workspace_id = $1 AND m.is_deleted = false`
		args := []interface{}{wsID}

		if status != "" {
			query += " AND m.status = $2"
			args = append(args, status)
		}
		query += " ORDER BY m.scheduled_at DESC"

		type meetingRow struct {
			model.Meeting
			ParticipantCount int `db:"participant_count" json:"participant_count"`
		}

		var meetings []meetingRow
		err := h.db.SelectContext(r.Context(), &meetings, query, args...)
		if err != nil {
			h.logger.Error("list meetings", "error", err)
			Error(w, http.StatusInternalServerError, "failed to list meetings")
			return
		}
		if meetings == nil {
			meetings = []meetingRow{}
		}
		JSON(w, http.StatusOK, meetings)
	}
}

func (h *Handler) CreateMeeting() http.HandlerFunc {
	type request struct {
		Title          string      `json:"title"`
		Description    *string     `json:"description"`
		Mode           string      `json:"mode"`
		ScheduledAt    string      `json:"scheduled_at"`
		ParticipantIDs []uuid.UUID `json:"participant_ids"`
		AgendaItems    []string    `json:"agenda_items"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Title == "" {
			Error(w, http.StatusBadRequest, "title is required")
			return
		}
		if req.ScheduledAt == "" {
			Error(w, http.StatusBadRequest, "scheduled_at is required")
			return
		}
		if req.Mode == "" {
			req.Mode = model.MeetingModeGeneral
		}

		agendaJSON := []byte("[]")
		if len(req.AgendaItems) > 0 {
			type agendaItem struct {
				ID        string `json:"id"`
				Text      string `json:"text"`
				Completed bool   `json:"completed"`
			}
			items := make([]agendaItem, len(req.AgendaItems))
			for i, text := range req.AgendaItems {
				items[i] = agendaItem{ID: uuid.New().String(), Text: text, Completed: false}
			}
			agendaJSON, _ = json.Marshal(items)
		}

		var meeting model.Meeting
		err := h.db.GetContext(r.Context(), &meeting,
			`INSERT INTO meetings (workspace_id, title, description, mode, scheduled_at, agenda_items, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
			wsID, req.Title, req.Description, req.Mode, req.ScheduledAt, agendaJSON, userID,
		)
		if err != nil {
			h.logger.Error("create meeting", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create meeting")
			return
		}

		h.db.ExecContext(r.Context(),
			`INSERT INTO meeting_participants (meeting_id, user_id, role) VALUES ($1, $2, 'organizer')`,
			meeting.ID, userID,
		)
		for _, pid := range req.ParticipantIDs {
			if pid != userID {
				h.db.ExecContext(r.Context(),
					`INSERT INTO meeting_participants (meeting_id, user_id, role) VALUES ($1, $2, 'participant') ON CONFLICT DO NOTHING`,
					meeting.ID, pid,
				)
			}
		}

		go h.logActivity(context.Background(), wsID, userID, meeting.ID, "create", "meeting", &meeting.Title, nil)

		desc := ""
		if meeting.Description != nil {
			desc = *meeting.Description
		}
		go h.syncMeetingToGoogleCalendar(context.Background(), userID, meeting.ID, wsID, meeting.Title, desc, meeting.ScheduledAt)

		JSON(w, http.StatusCreated, meeting)
	}
}

func (h *Handler) GetMeeting() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var meeting model.Meeting
		err = h.db.GetContext(r.Context(), &meeting,
			"SELECT * FROM meetings WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			meetingID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}

		var participants []model.MeetingParticipantDetail
		h.db.SelectContext(r.Context(), &participants,
			`SELECT mp.user_id, mp.role, u.display_name, u.avatar_color
			 FROM meeting_participants mp
			 JOIN users u ON mp.user_id = u.id
			 WHERE mp.meeting_id = $1`, meetingID,
		)
		if participants == nil {
			participants = []model.MeetingParticipantDetail{}
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"meeting":      meeting,
			"participants": participants,
		})
	}
}

func (h *Handler) UpdateMeeting() http.HandlerFunc {
	type request struct {
		Title       *string          `json:"title"`
		Description *string          `json:"description"`
		Mode        *string          `json:"mode"`
		Status      *string          `json:"status"`
		ScheduledAt *string          `json:"scheduled_at"`
		Notes       *string          `json:"notes"`
		AgendaItems *json.RawMessage `json:"agenda_items"`
		ActionItems *json.RawMessage `json:"action_items"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var prev model.Meeting
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM meetings WHERE id = $1 AND workspace_id = $2", meetingID, wsID)

		var meeting model.Meeting
		err = h.db.GetContext(r.Context(), &meeting,
			`UPDATE meetings SET
				title = COALESCE($3, title),
				description = COALESCE($4, description),
				mode = COALESCE($5, mode),
				status = COALESCE($6, status),
				scheduled_at = COALESCE($7, scheduled_at),
				notes = COALESCE($8, notes),
				agenda_items = COALESCE($9, agenda_items),
				action_items = COALESCE($10, action_items),
				ended_at = CASE WHEN $6 = 'ended' THEN now() ELSE ended_at END,
				updated_at = now()
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			meetingID, wsID, req.Title, req.Description, req.Mode, req.Status,
			req.ScheduledAt, req.Notes, req.AgendaItems, req.ActionItems,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "meeting not found")
				return
			}
			h.logger.Error("update meeting", "error", err)
			Error(w, http.StatusInternalServerError, "failed to update meeting")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, meeting.ID, "update", "meeting", &meeting.Title, prev)

		desc := ""
		if meeting.Description != nil {
			desc = *meeting.Description
		}
		go h.syncMeetingToGoogleCalendar(context.Background(), userID, meeting.ID, wsID, meeting.Title, desc, meeting.ScheduledAt)

		JSON(w, http.StatusOK, meeting)
	}
}

func (h *Handler) DeleteMeeting() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}
		var prev model.Meeting
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM meetings WHERE id = $1 AND workspace_id = $2", meetingID, wsID)
		h.db.ExecContext(r.Context(),
			"UPDATE meetings SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			meetingID, wsID,
		)
		go h.logActivity(context.Background(), wsID, userID, meetingID, "delete", "meeting", &prev.Title, prev)
		JSON(w, http.StatusOK, map[string]string{"message": "meeting deleted"})
	}
}

func (h *Handler) AddMeetingParticipant() http.HandlerFunc {
	type request struct {
		UserID uuid.UUID `json:"user_id"`
		Role   string    `json:"role"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}
		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM meetings WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			meetingID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Role == "" {
			req.Role = "participant"
		}
		var p model.MeetingParticipant
		err = h.db.GetContext(r.Context(), &p,
			`INSERT INTO meeting_participants (meeting_id, user_id, role) VALUES ($1, $2, $3)
			 ON CONFLICT (meeting_id, user_id) DO UPDATE SET role = $3 RETURNING *`,
			meetingID, req.UserID, req.Role,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to add participant")
			return
		}
		JSON(w, http.StatusCreated, p)
	}
}

func (h *Handler) RemoveMeetingParticipant() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}
		userID, err := uuid.Parse(chi.URLParam(r, "userID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid user ID")
			return
		}
		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM meetings WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			meetingID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}
		h.db.ExecContext(r.Context(),
			"DELETE FROM meeting_participants WHERE meeting_id = $1 AND user_id = $2",
			meetingID, userID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "participant removed"})
	}
}

func (h *Handler) ConvertActionItemToTask() http.HandlerFunc {
	type request struct {
		ActionItemID string `json:"action_item_id"`
		Title        string `json:"title"`
		AssigneeID   *uuid.UUID `json:"assignee_id"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil || req.Title == "" {
			Error(w, http.StatusBadRequest, "title is required")
			return
		}

		var task model.Task
		err = h.db.GetContext(r.Context(), &task,
			`INSERT INTO tasks (workspace_id, title, status, priority, assignee_user_id, created_by_user_id, sort_order)
			 VALUES ($1, $2, 'todo', 'medium', $3, $4, 0) RETURNING *`,
			wsID, req.Title, req.AssigneeID, userID,
		)
		if err != nil {
			h.logger.Error("convert action item to task", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create task")
			return
		}

		if req.ActionItemID != "" {
			if _, err := h.db.ExecContext(r.Context(),
				`UPDATE meetings SET action_items = COALESCE((
					SELECT jsonb_agg(
						CASE WHEN item->>'id' = $3
						THEN item || jsonb_build_object('converted_task_id', $4::text)
						ELSE item END
					) FROM jsonb_array_elements(COALESCE(action_items, '[]'::jsonb)) AS item
				), '[]'::jsonb) WHERE id = $1 AND workspace_id = $2`,
				meetingID, wsID, req.ActionItemID, task.ID.String(),
			); err != nil {
				h.logger.Error("update meeting action_items on convert", "error", err)
				Error(w, http.StatusInternalServerError, "failed to update meeting action item")
				return
			}
		}

		go h.logActivity(context.Background(), wsID, userID, task.ID, "create", "task", &task.Title, nil)
		JSON(w, http.StatusCreated, task)
	}
}

func (h *Handler) ToggleActionItemComplete() http.HandlerFunc {
	type request struct {
		ActionItemID string `json:"action_item_id"`
		Completed    bool   `json:"completed"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil || req.ActionItemID == "" {
			Error(w, http.StatusBadRequest, "action_item_id is required")
			return
		}

		// Update the action item's completed status in JSONB
		if _, err := h.db.ExecContext(r.Context(),
			`UPDATE meetings SET action_items = COALESCE((
				SELECT jsonb_agg(
					CASE WHEN item->>'id' = $3
					THEN item || jsonb_build_object('completed', $4::boolean)
					ELSE item END
				) FROM jsonb_array_elements(COALESCE(action_items, '[]'::jsonb)) AS item
			), '[]'::jsonb), updated_at = now() WHERE id = $1 AND workspace_id = $2`,
			meetingID, wsID, req.ActionItemID, req.Completed,
		); err != nil {
			h.logger.Error("toggle action item complete", "error", err)
			Error(w, http.StatusInternalServerError, "failed to update action item")
			return
		}

		// If this action item has a converted_task_id, sync the task status
		var meeting model.Meeting
		err = h.db.GetContext(r.Context(), &meeting,
			"SELECT action_items FROM meetings WHERE id = $1 AND workspace_id = $2",
			meetingID, wsID,
		)
		if err == nil {
			var items []struct {
				ID              string  `json:"id"`
				ConvertedTaskID *string `json:"converted_task_id"`
			}
			json.Unmarshal(meeting.ActionItems, &items)
			for _, item := range items {
				if item.ID == req.ActionItemID && item.ConvertedTaskID != nil && *item.ConvertedTaskID != "" {
					taskID, parseErr := uuid.Parse(*item.ConvertedTaskID)
					if parseErr == nil {
						newStatus := "todo"
						if req.Completed {
							newStatus = "done"
						}
						h.db.ExecContext(r.Context(),
							`UPDATE tasks SET status = $2,
								completed_at = CASE WHEN $2 = 'done' THEN now() ELSE NULL END,
								updated_at = now()
							WHERE id = $1 AND workspace_id = $3`,
							taskID, newStatus, wsID,
						)
					}
				}
			}
		}

		JSON(w, http.StatusOK, map[string]string{"message": "action item updated"})
	}
}

func (h *Handler) UploadRecording() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM meetings WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			meetingID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}

		maxBytes := int64(200 * 1024 * 1024) // 200MB for recordings
		r.Body = http.MaxBytesReader(w, r.Body, maxBytes)

		if err := r.ParseMultipartForm(10 << 20); err != nil {
			Error(w, http.StatusBadRequest, "file too large or invalid form data")
			return
		}

		audioFile, audioHeader, err := r.FormFile("audio")
		if err != nil {
			Error(w, http.StatusBadRequest, "missing audio file")
			return
		}
		defer audioFile.Close()

		var metadataEvents []transcribe.MetadataEvent
		metadataFile, _, metaErr := r.FormFile("metadata")
		if metaErr == nil {
			defer metadataFile.Close()
			metaBytes, _ := io.ReadAll(metadataFile)
			json.Unmarshal(metaBytes, &metadataEvents)
		}

		storageKey := fmt.Sprintf("workspaces/%s/recordings/%s.webm", wsID, meetingID)
		bucket := h.config.MinioBucketName

		contentType := audioHeader.Header.Get("Content-Type")
		if contentType == "" {
			contentType = "audio/webm"
		}

		if h.minio != nil {
			h.ensureBucket(r.Context(), bucket)
			_, err = h.minio.PutObject(r.Context(), bucket, storageKey, audioFile, audioHeader.Size, minio.PutObjectOptions{
				ContentType: contentType,
			})
			if err != nil {
				h.logger.Error("upload recording to minio", "error", err)
				Error(w, http.StatusInternalServerError, "failed to store recording")
				return
			}
		}

		metadataJSON, _ := json.Marshal(metadataEvents)
		fileName := audioHeader.Filename

		_, err = h.db.ExecContext(r.Context(),
			`UPDATE meetings SET
				recording_storage_key = $3,
				recording_file_name = $4,
				recording_size_bytes = $5,
				recording_metadata = $6,
				transcript_status = 'processing',
				updated_at = now()
			WHERE id = $1 AND workspace_id = $2`,
			meetingID, wsID, storageKey, fileName, audioHeader.Size, metadataJSON,
		)
		if err != nil {
			h.logger.Error("update meeting recording", "error", err)
			Error(w, http.StatusInternalServerError, "failed to update meeting")
			return
		}

		go h.runTranscription(context.Background(), wsID, meetingID, storageKey, bucket, metadataEvents)

		JSON(w, http.StatusOK, map[string]string{
			"message": "recording uploaded, transcription started",
			"status":  "processing",
		})
	}
}

func (h *Handler) runTranscription(ctx context.Context, wsID, meetingID uuid.UUID, storageKey, bucket string, metadata []transcribe.MetadataEvent) {
	tmpFile, err := os.CreateTemp("", "nexus-recording-*.webm")
	if err != nil {
		h.logger.Error("create temp file for transcription", "error", err)
		h.setTranscriptStatus(ctx, meetingID, wsID, "failed")
		return
	}
	defer os.Remove(tmpFile.Name())
	defer tmpFile.Close()

	if h.minio != nil {
		obj, err := h.minio.GetObject(ctx, bucket, storageKey, minio.GetObjectOptions{})
		if err != nil {
			h.logger.Error("download recording from minio", "error", err)
			h.setTranscriptStatus(ctx, meetingID, wsID, "failed")
			return
		}
		defer obj.Close()
		if _, err := io.Copy(tmpFile, obj); err != nil {
			h.logger.Error("write recording to temp file", "error", err)
			h.setTranscriptStatus(ctx, meetingID, wsID, "failed")
			return
		}
		tmpFile.Close()
	}

	segments, err := h.transcriber.Transcribe(ctx, tmpFile.Name())
	if err != nil {
		h.logger.Error("whisper transcription failed", "error", err)
		h.setTranscriptStatus(ctx, meetingID, wsID, "failed")
		return
	}

	aligned := h.transcriber.AlignSpeakers(segments, metadata)

	var textParts []string
	for _, seg := range aligned {
		if seg.Speaker != "Unknown" {
			textParts = append(textParts, fmt.Sprintf("[%s]: %s", seg.Speaker, seg.Text))
		} else {
			textParts = append(textParts, seg.Text)
		}
	}
	fullText := strings.Join(textParts, "\n")

	segmentsJSON, _ := json.Marshal(aligned)

	_, err = h.db.ExecContext(ctx,
		`UPDATE meetings SET
			transcript_status = 'completed',
			transcript_text = $3,
			transcript_segments = $4,
			updated_at = now()
		WHERE id = $1 AND workspace_id = $2`,
		meetingID, wsID, fullText, segmentsJSON,
	)
	if err != nil {
		h.logger.Error("save transcript", "error", err)
		h.setTranscriptStatus(ctx, meetingID, wsID, "failed")
		return
	}

	h.logger.Info("transcription completed", "meetingID", meetingID, "segments", len(aligned))
}

func (h *Handler) setTranscriptStatus(ctx context.Context, meetingID, wsID uuid.UUID, status string) {
	h.db.ExecContext(ctx,
		`UPDATE meetings SET transcript_status = $3, updated_at = now() WHERE id = $1 AND workspace_id = $2`,
		meetingID, wsID, status,
	)
}

func (h *Handler) GetTranscript() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		meetingID, err := uuid.Parse(chi.URLParam(r, "meetingID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var meeting model.Meeting
		err = h.db.GetContext(r.Context(), &meeting,
			"SELECT * FROM meetings WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			meetingID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"transcript_status":   meeting.TranscriptStatus,
			"transcript_text":     meeting.TranscriptText,
			"transcript_segments": meeting.TranscriptSegments,
			"recording_metadata":  meeting.RecordingMetadata,
			"recording_file_name": meeting.RecordingFileName,
		})
	}
}
