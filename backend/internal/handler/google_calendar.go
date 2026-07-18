package handler

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/gcal"
	"github.com/nexusos/backend/internal/middleware"
)

func (h *Handler) signGCalState(userID uuid.UUID) string {
	expUnix := time.Now().Add(10 * time.Minute).Unix()
	payload := fmt.Sprintf("%s|%d", userID.String(), expUnix)
	mac := hmac.New(sha256.New, []byte(h.config.SecretKey))
	mac.Write([]byte(payload))
	sig := hex.EncodeToString(mac.Sum(nil))
	return fmt.Sprintf("%s|%s", payload, sig)
}

func (h *Handler) verifyGCalState(state string) (uuid.UUID, error) {
	parts := strings.Split(state, "|")
	if len(parts) != 3 {
		return uuid.Nil, errors.New("malformed state")
	}
	userIDStr, expStr, sigHex := parts[0], parts[1], parts[2]

	expUnix, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil {
		return uuid.Nil, errors.New("invalid expiry")
	}
	if time.Now().Unix() > expUnix {
		return uuid.Nil, errors.New("state expired")
	}

	payload := userIDStr + "|" + expStr
	mac := hmac.New(sha256.New, []byte(h.config.SecretKey))
	mac.Write([]byte(payload))
	expectedSig := mac.Sum(nil)

	providedSig, err := hex.DecodeString(sigHex)
	if err != nil || !hmac.Equal(providedSig, expectedSig) {
		return uuid.Nil, errors.New("invalid signature")
	}

	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		return uuid.Nil, errors.New("invalid user id")
	}
	return userID, nil
}

func (h *Handler) frontendBaseURL() string {
	if v := strings.TrimSpace(os.Getenv("FRONTEND_URL")); v != "" {
		return strings.TrimRight(v, "/")
	}
	if h.config != nil {
		for _, origin := range h.config.AllowedOrigins {
			o := strings.TrimSpace(origin)
			if o != "" && o != "*" {
				return strings.TrimRight(o, "/")
			}
		}
	}
	return "http://localhost:3000"
}

func (h *Handler) GoogleCalendarAuthURL() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !h.gcal.IsConfigured() {
			Error(w, http.StatusServiceUnavailable, "Google Calendar integration not configured")
			return
		}
		userID := middleware.GetUserID(r.Context())
		state := h.signGCalState(userID)
		url := h.gcal.AuthURL(state)
		JSON(w, http.StatusOK, map[string]string{"url": url})
	}
}

func (h *Handler) GoogleCalendarCallback() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		code := r.URL.Query().Get("code")
		state := r.URL.Query().Get("state")

		if code == "" || state == "" {
			http.Error(w, "Missing code or state", http.StatusBadRequest)
			return
		}

		userID, err := h.verifyGCalState(state)
		if err != nil {
			h.logger.Warn("invalid google oauth state", "error", err)
			http.Error(w, "Invalid or expired state", http.StatusBadRequest)
			return
		}

		token, err := h.gcal.ExchangeCode(r.Context(), code)
		if err != nil {
			h.logger.Error("google oauth exchange failed", "error", err)
			http.Error(w, "OAuth exchange failed", http.StatusBadRequest)
			return
		}

		if err := h.gcal.SaveToken(r.Context(), userID, token); err != nil {
			h.logger.Error("save google token", "error", err)
			http.Error(w, "Failed to save token", http.StatusInternalServerError)
			return
		}

		// Redirect back to frontend settings page
		http.Redirect(w, r, h.frontendBaseURL()+"/settings?gcal=connected", http.StatusTemporaryRedirect)
	}
}

func (h *Handler) GoogleCalendarStatus() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		connected := h.gcal.HasToken(r.Context(), userID)
		JSON(w, http.StatusOK, map[string]interface{}{
			"configured": h.gcal.IsConfigured(),
			"connected":  connected,
		})
	}
}

func (h *Handler) GoogleCalendarDisconnect() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		h.gcal.DeleteToken(r.Context(), userID)
		JSON(w, http.StatusOK, map[string]string{"message": "Google Calendar disconnected"})
	}
}

func (h *Handler) GoogleCalendarSyncMeeting() http.HandlerFunc {
	type request struct {
		MeetingID string `json:"meeting_id"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		wsID := middleware.GetWorkspaceID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request")
			return
		}

		meetingUUID, err := uuid.Parse(req.MeetingID)
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid meeting ID")
			return
		}

		var meeting struct {
			Title         string    `db:"title"`
			Description   *string   `db:"description"`
			ScheduledAt   time.Time `db:"scheduled_at"`
			GoogleEventID *string   `db:"google_event_id"`
		}
		err = h.db.GetContext(r.Context(), &meeting,
			"SELECT title, description, scheduled_at, google_event_id FROM meetings WHERE id = $1 AND workspace_id = $2",
			meetingUUID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "meeting not found")
			return
		}

		desc := ""
		if meeting.Description != nil {
			desc = *meeting.Description
		}

		data := gcal.MeetingEventData{
			Title:       meeting.Title,
			Description: desc,
			StartTime:   meeting.ScheduledAt,
			Duration:    time.Hour,
		}

		if meeting.GoogleEventID != nil && *meeting.GoogleEventID != "" {
			err = h.gcal.UpdateMeetingEvent(r.Context(), userID, *meeting.GoogleEventID, data)
			if err != nil {
				h.logger.Error("update google calendar event", "error", err)
				Error(w, http.StatusInternalServerError, "failed to update calendar event")
				return
			}
			JSON(w, http.StatusOK, map[string]string{"google_event_id": *meeting.GoogleEventID, "action": "updated"})
		} else {
			eventID, err := h.gcal.CreateMeetingEvent(r.Context(), userID, data)
			if err != nil {
				h.logger.Error("create google calendar event", "error", err)
				Error(w, http.StatusInternalServerError, "failed to create calendar event")
				return
			}
			h.db.ExecContext(r.Context(),
				"UPDATE meetings SET google_event_id = $2 WHERE id = $1", meetingUUID, eventID,
			)
			JSON(w, http.StatusOK, map[string]string{"google_event_id": eventID, "action": "created"})
		}
	}
}

func (h *Handler) GoogleCalendarSyncTask() http.HandlerFunc {
	type request struct {
		TaskID string `json:"task_id"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		wsID := middleware.GetWorkspaceID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request")
			return
		}

		taskUUID, err := uuid.Parse(req.TaskID)
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}

		var task struct {
			Title         string     `db:"title"`
			Status        string     `db:"status"`
			Priority      string     `db:"priority"`
			DueDate       *time.Time `db:"due_date"`
			GoogleEventID *string    `db:"google_event_id"`
		}
		err = h.db.GetContext(r.Context(), &task,
			"SELECT title, status, priority, due_date, google_event_id FROM tasks WHERE id = $1 AND workspace_id = $2",
			taskUUID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "task not found")
			return
		}

		if task.DueDate == nil {
			Error(w, http.StatusBadRequest, "task has no due date — set a due date first")
			return
		}

		data := gcal.TaskEventData{
			Title:    task.Title,
			Priority: task.Priority,
			Status:   task.Status,
			DueDate:  *task.DueDate,
		}

		if task.GoogleEventID != nil && *task.GoogleEventID != "" {
			err = h.gcal.UpdateTaskEvent(r.Context(), userID, *task.GoogleEventID, data)
			if err != nil {
				h.logger.Error("update google calendar task event", "error", err)
				Error(w, http.StatusInternalServerError, "failed to update calendar event")
				return
			}
			JSON(w, http.StatusOK, map[string]string{"google_event_id": *task.GoogleEventID, "action": "updated"})
		} else {
			eventID, err := h.gcal.CreateTaskEvent(r.Context(), userID, data)
			if err != nil {
				h.logger.Error("create google calendar task event", "error", err)
				Error(w, http.StatusInternalServerError, "failed to create calendar event")
				return
			}
			h.db.ExecContext(r.Context(),
				"UPDATE tasks SET google_event_id = $2 WHERE id = $1", taskUUID, eventID,
			)
			JSON(w, http.StatusOK, map[string]string{"google_event_id": eventID, "action": "created"})
		}
	}
}

func (h *Handler) syncMeetingToGoogleCalendar(ctx context.Context, userID, meetingID, wsID uuid.UUID, title string, desc string, scheduledAt time.Time) {
	if !h.gcal.IsConfigured() || !h.gcal.HasToken(ctx, userID) {
		return
	}

	var googleEventID *string
	h.db.GetContext(ctx, &googleEventID, "SELECT google_event_id FROM meetings WHERE id = $1 AND workspace_id = $2", meetingID, wsID)

	data := gcal.MeetingEventData{
		Title:       title,
		Description: desc,
		StartTime:   scheduledAt,
		Duration:    time.Hour,
	}

	if googleEventID != nil && *googleEventID != "" {
		h.gcal.UpdateMeetingEvent(ctx, userID, *googleEventID, data)
	} else {
		eventID, err := h.gcal.CreateMeetingEvent(ctx, userID, data)
		if err == nil {
			h.db.ExecContext(ctx, "UPDATE meetings SET google_event_id = $2 WHERE id = $1", meetingID, eventID)
		}
	}
}

func (h *Handler) syncTaskToGoogleCalendar(ctx context.Context, userID, taskID, wsID uuid.UUID, title, status, priority string, dueDate *time.Time) {
	if !h.gcal.IsConfigured() || !h.gcal.HasToken(ctx, userID) || dueDate == nil {
		return
	}

	var googleEventID *string
	h.db.GetContext(ctx, &googleEventID, "SELECT google_event_id FROM tasks WHERE id = $1 AND workspace_id = $2", taskID, wsID)

	data := gcal.TaskEventData{
		Title:    title,
		Priority: priority,
		Status:   status,
		DueDate:  *dueDate,
	}

	if googleEventID != nil && *googleEventID != "" {
		h.gcal.UpdateTaskEvent(ctx, userID, *googleEventID, data)
	} else {
		eventID, err := h.gcal.CreateTaskEvent(ctx, userID, data)
		if err == nil {
			h.db.ExecContext(ctx, "UPDATE tasks SET google_event_id = $2 WHERE id = $1", taskID, eventID)
		}
	}
}
