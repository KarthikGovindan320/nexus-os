package handler

import (
	"context"
	"fmt"
	"net/http"
	"path/filepath"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListFiles() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID := r.URL.Query().Get("page_id")

		query := `SELECT * FROM file_attachments WHERE workspace_id = $1 AND is_deleted = false`
		args := []interface{}{wsID}
		argIdx := 2

		if pageID != "" {
			pid, err := uuid.Parse(pageID)
			if err == nil {
				query += " AND page_id = $" + itoa(argIdx)
				args = append(args, pid)
				argIdx++
			}
		}
		query += " ORDER BY created_at DESC"

		var files []model.FileAttachment
		err := h.db.SelectContext(r.Context(), &files, query, args...)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list files")
			return
		}
		if files == nil {
			files = []model.FileAttachment{}
		}
		JSON(w, http.StatusOK, files)
	}
}

func (h *Handler) UploadFile() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		if h.minio == nil {
			Error(w, http.StatusServiceUnavailable, "file storage is not configured")
			return
		}

		maxBytes := h.config.MaxUploadBytes()
		r.Body = http.MaxBytesReader(w, r.Body, maxBytes)

		if err := r.ParseMultipartForm(10 << 20); err != nil {
			Error(w, http.StatusBadRequest, "file too large or invalid form data")
			return
		}

		var pageID *uuid.UUID
		if pid := r.FormValue("page_id"); pid != "" {
			parsed, err := uuid.Parse(pid)
			if err != nil {
				Error(w, http.StatusBadRequest, "invalid page_id")
				return
			}
			var pageExists bool
			if err := h.db.GetContext(r.Context(), &pageExists,
				"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
				parsed, wsID,
			); err != nil || !pageExists {
				Error(w, http.StatusBadRequest, "page not found in this workspace")
				return
			}
			pageID = &parsed
		}

		file, header, err := r.FormFile("file")
		if err != nil {
			Error(w, http.StatusBadRequest, "missing file field")
			return
		}
		defer file.Close()

		ext := filepath.Ext(header.Filename)
		storedName := uuid.New().String() + ext
		storageKey := fmt.Sprintf("workspaces/%s/files/%s", wsID, storedName)
		bucket := h.config.MinioBucketName

		contentType := header.Header.Get("Content-Type")
		if contentType == "" {
			contentType = "application/octet-stream"
		}

		h.ensureBucket(r.Context(), bucket)
		_, err = h.minio.PutObject(r.Context(), bucket, storageKey, file, header.Size, minio.PutObjectOptions{
			ContentType: contentType,
		})
		if err != nil {
			h.logger.Error("upload file to minio", "error", err)
			Error(w, http.StatusInternalServerError, "failed to store file")
			return
		}

		var attachment model.FileAttachment
		err = h.db.GetContext(r.Context(), &attachment,
			`INSERT INTO file_attachments (workspace_id, page_id, uploaded_by_user_id, original_filename, stored_filename, mime_type, size_bytes, storage_bucket, storage_key)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
			wsID, pageID, userID, header.Filename, storedName, contentType, header.Size, bucket, storageKey,
		)
		if err != nil {
			h.logger.Error("insert file record", "error", err)
			Error(w, http.StatusInternalServerError, "failed to save file record")
			return
		}
		JSON(w, http.StatusCreated, attachment)
	}
}

func (h *Handler) DeleteFile() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		fileID, err := uuid.Parse(chi.URLParam(r, "fileID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid file ID")
			return
		}

		var f model.FileAttachment
		err = h.db.GetContext(r.Context(), &f,
			"SELECT * FROM file_attachments WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			fileID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "file not found")
			return
		}

		if h.minio != nil {
			h.minio.RemoveObject(r.Context(), f.StorageBucket, f.StorageKey, minio.RemoveObjectOptions{})
		}

		h.db.ExecContext(r.Context(),
			"UPDATE file_attachments SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			fileID, wsID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "file deleted"})
	}
}

func (h *Handler) ensureBucket(ctx context.Context, bucket string) {
	exists, err := h.minio.BucketExists(ctx, bucket)
	if err != nil || exists {
		return
	}
	h.minio.MakeBucket(ctx, bucket, minio.MakeBucketOptions{})
}
