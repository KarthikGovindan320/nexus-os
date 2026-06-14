package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListPages() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		var pages []model.Page
		err := h.db.SelectContext(r.Context(), &pages,
			`SELECT id, workspace_id, parent_page_id, title, icon_emoji, cover_image_url,
					content_type, created_by_user_id, last_edited_by_user_id,
					created_at, updated_at, sort_order, is_deleted, deleted_at, word_count, is_locked
			 FROM pages WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY sort_order, created_at`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list pages")
			return
		}
		if pages == nil {
			pages = []model.Page{}
		}
		JSON(w, http.StatusOK, pages)
	}
}

func (h *Handler) CreatePage() http.HandlerFunc {
	type request struct {
		Title        string           `json:"title"`
		ParentPageID *uuid.UUID       `json:"parent_page_id"`
		ContentType  string           `json:"content_type"`
		IconEmoji    *string          `json:"icon_emoji"`
		ContentJSON  *json.RawMessage `json:"content_json"`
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
			req.Title = "Untitled"
		}
		if req.ContentType == "" {
			req.ContentType = model.ContentTypeDocument
		}

		if req.ParentPageID != nil {
			var parentExists bool
			if err := h.db.GetContext(r.Context(), &parentExists,
				"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
				*req.ParentPageID, wsID,
			); err != nil || !parentExists {
				Error(w, http.StatusBadRequest, "parent page not found in this workspace")
				return
			}
		}

		var maxSort float64
		h.db.GetContext(r.Context(), &maxSort,
			"SELECT COALESCE(MAX(sort_order), 0) FROM pages WHERE workspace_id = $1 AND parent_page_id IS NOT DISTINCT FROM $2 AND is_deleted = false",
			wsID, req.ParentPageID,
		)

		var page model.Page
		err := h.db.GetContext(r.Context(), &page,
			`INSERT INTO pages (workspace_id, parent_page_id, title, icon_emoji, content_type, content_json, created_by_user_id, sort_order)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
			wsID, req.ParentPageID, req.Title, req.IconEmoji, req.ContentType, req.ContentJSON, userID, maxSort+1,
		)
		if err != nil {
			h.logger.Error("create page", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create page")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, page.ID, "create", "page", &page.Title, nil)
		JSON(w, http.StatusCreated, page)
	}
}

func (h *Handler) GetPage() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}

		var page model.Page
		err = h.db.GetContext(r.Context(), &page,
			"SELECT * FROM pages WHERE id = $1 AND workspace_id = $2", pageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "page not found")
			return
		}
		JSON(w, http.StatusOK, page)
	}
}

func (h *Handler) UpdatePage() http.HandlerFunc {
	type request struct {
		Title         *string          `json:"title"`
		IconEmoji     *string          `json:"icon_emoji"`
		CoverImageURL *string          `json:"cover_image_url"`
		ContentJSON   *json.RawMessage `json:"content_json"`
		ContentText   *string          `json:"content_text"`
		ParentPageID  *uuid.UUID       `json:"parent_page_id"`
		SortOrder     *float64         `json:"sort_order"`
		IsLocked      *bool            `json:"is_locked"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var isLocked bool
		if err := h.db.GetContext(r.Context(), &isLocked,
			"SELECT is_locked FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			pageID, wsID,
		); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "page not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to load page")
			return
		}
		if isLocked && (req.IsLocked == nil || *req.IsLocked) {
			Error(w, http.StatusForbidden, "page is locked")
			return
		}

		if req.ParentPageID != nil {
			if *req.ParentPageID == pageID {
				Error(w, http.StatusBadRequest, "page cannot be its own parent")
				return
			}
			var parentExists bool
			if err := h.db.GetContext(r.Context(), &parentExists,
				"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
				*req.ParentPageID, wsID,
			); err != nil || !parentExists {
				Error(w, http.StatusBadRequest, "parent page not found in this workspace")
				return
			}
			var hasCycle bool
			if err := h.db.GetContext(r.Context(), &hasCycle,
				`WITH RECURSIVE ancestors AS (
					SELECT id, parent_page_id FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false
					UNION ALL
					SELECT p.id, p.parent_page_id FROM pages p
					JOIN ancestors a ON p.id = a.parent_page_id
					WHERE p.workspace_id = $2 AND p.is_deleted = false
				)
				SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = $3)`,
				*req.ParentPageID, wsID, pageID,
			); err == nil && hasCycle {
				Error(w, http.StatusBadRequest, "circular parent reference is not allowed")
				return
			}
		}

		var page model.Page
		err = h.db.GetContext(r.Context(), &page,
			`UPDATE pages SET
				title = COALESCE($3, title),
				icon_emoji = COALESCE($4, icon_emoji),
				cover_image_url = COALESCE($5, cover_image_url),
				content_json = COALESCE($6, content_json),
				content_text = COALESCE($7, content_text),
				parent_page_id = COALESCE($8, parent_page_id),
				sort_order = COALESCE($9, sort_order),
				is_locked = COALESCE($10, is_locked),
				last_edited_by_user_id = $11
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			pageID, wsID, req.Title, req.IconEmoji, req.CoverImageURL,
			req.ContentJSON, req.ContentText, req.ParentPageID, req.SortOrder,
			req.IsLocked, userID,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "page not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update page")
			return
		}
		JSON(w, http.StatusOK, page)
	}
}

func (h *Handler) DeletePage() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}
		var prev model.Page
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM pages WHERE id = $1 AND workspace_id = $2", pageID, wsID)
		now := time.Now()
		h.db.ExecContext(r.Context(),
			"UPDATE pages SET is_deleted = true, deleted_at = $3 WHERE id = $1 AND workspace_id = $2",
			pageID, wsID, now,
		)
		go h.logActivity(context.Background(), wsID, userID, pageID, "delete", "page", &prev.Title, prev)
		JSON(w, http.StatusOK, map[string]string{"message": "page moved to trash"})
	}
}

func (h *Handler) RestorePage() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}
		var page model.Page
		err = h.db.GetContext(r.Context(), &page,
			`UPDATE pages SET is_deleted = false, deleted_at = NULL
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			pageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "page not found")
			return
		}
		JSON(w, http.StatusOK, page)
	}
}

func (h *Handler) GetPageTree() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var pages []model.Page
		err := h.db.SelectContext(r.Context(), &pages,
			`SELECT id, workspace_id, parent_page_id, title, icon_emoji, content_type,
					created_at, updated_at, sort_order, is_deleted
			 FROM pages WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY sort_order, created_at`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to load pages")
			return
		}

		var favorites []uuid.UUID
		h.db.SelectContext(r.Context(), &favorites,
			"SELECT page_id FROM page_favorites WHERE user_id = $1 AND workspace_id = $2",
			userID, wsID,
		)
		favSet := make(map[uuid.UUID]bool, len(favorites))
		for _, id := range favorites {
			favSet[id] = true
		}

		tree := buildPageTree(pages, favSet)
		JSON(w, http.StatusOK, tree)
	}
}

func buildPageTree(pages []model.Page, favorites map[uuid.UUID]bool) []model.PageTreeItem {
	children := make(map[uuid.UUID][]model.Page)
	var roots []model.Page

	for _, p := range pages {
		if p.ParentPageID == nil {
			roots = append(roots, p)
		} else {
			children[*p.ParentPageID] = append(children[*p.ParentPageID], p)
		}
	}

	sort.Slice(roots, func(i, j int) bool {
		return roots[i].SortOrder < roots[j].SortOrder
	})

	var build func(pages []model.Page) []model.PageTreeItem
	build = func(pages []model.Page) []model.PageTreeItem {
		items := make([]model.PageTreeItem, 0, len(pages))
		for _, p := range pages {
			item := model.PageTreeItem{
				Page:        p,
				IsFavorited: favorites[p.ID],
				Children:    build(children[p.ID]),
			}
			items = append(items, item)
		}
		return items
	}

	return build(roots)
}

func (h *Handler) ToggleFavorite() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}

		var pageExists bool
		if err := h.db.GetContext(r.Context(), &pageExists,
			"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			pageID, wsID,
		); err != nil || !pageExists {
			Error(w, http.StatusNotFound, "page not found")
			return
		}

		var exists bool
		h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM page_favorites WHERE user_id = $1 AND page_id = $2)",
			userID, pageID,
		)

		if exists {
			h.db.ExecContext(r.Context(),
				"DELETE FROM page_favorites WHERE user_id = $1 AND page_id = $2",
				userID, pageID,
			)
			JSON(w, http.StatusOK, map[string]bool{"is_favorited": false})
		} else {
			h.db.ExecContext(r.Context(),
				"INSERT INTO page_favorites (user_id, page_id, workspace_id) VALUES ($1, $2, $3)",
				userID, pageID, wsID,
			)
			JSON(w, http.StatusOK, map[string]bool{"is_favorited": true})
		}
	}
}

func (h *Handler) ListVersions() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}

		var pageExists bool
		if err := h.db.GetContext(r.Context(), &pageExists,
			"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2)",
			pageID, wsID,
		); err != nil || !pageExists {
			Error(w, http.StatusNotFound, "page not found")
			return
		}
		var versions []model.PageVersion
		err = h.db.SelectContext(r.Context(), &versions,
			`SELECT id, page_id, version_number, created_by_user_id, created_at, description, is_named, name
			 FROM page_versions WHERE page_id = $1 ORDER BY version_number DESC`, pageID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list versions")
			return
		}
		if versions == nil {
			versions = []model.PageVersion{}
		}
		JSON(w, http.StatusOK, versions)
	}
}

func (h *Handler) CreateVersion() http.HandlerFunc {
	type request struct {
		Description *string `json:"description"`
		Name        *string `json:"name"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}

		var req request
		decode(r, &req)

		var page model.Page
		err = h.db.GetContext(r.Context(), &page,
			"SELECT * FROM pages WHERE id = $1 AND workspace_id = $2", pageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "page not found")
			return
		}

		var maxVersion int
		h.db.GetContext(r.Context(), &maxVersion,
			"SELECT COALESCE(MAX(version_number), 0) FROM page_versions WHERE page_id = $1", pageID,
		)

		isNamed := req.Name != nil

		var version model.PageVersion
		err = h.db.GetContext(r.Context(), &version,
			`INSERT INTO page_versions (page_id, version_number, snapshot_json, yjs_state, created_by_user_id, description, is_named, name)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
			pageID, maxVersion+1, page.ContentJSON, page.YjsState, userID, req.Description, isNamed, req.Name,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to create version")
			return
		}
		JSON(w, http.StatusCreated, version)
	}
}

func (h *Handler) RestoreVersion() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}
		versionID, err := uuid.Parse(chi.URLParam(r, "versionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid version ID")
			return
		}

		var pageExists bool
		if err := h.db.GetContext(r.Context(), &pageExists,
			"SELECT EXISTS(SELECT 1 FROM pages WHERE id = $1 AND workspace_id = $2)",
			pageID, wsID,
		); err != nil || !pageExists {
			Error(w, http.StatusNotFound, "page not found")
			return
		}

		var version model.PageVersion
		err = h.db.GetContext(r.Context(), &version,
			"SELECT * FROM page_versions WHERE id = $1 AND page_id = $2", versionID, pageID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "version not found")
			return
		}

		var page model.Page
		err = h.db.GetContext(r.Context(), &page,
			`UPDATE pages SET content_json = $3, yjs_state = $4, last_edited_by_user_id = $5
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			pageID, wsID, version.SnapshotJSON, version.YjsState, userID,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "page not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to restore version")
			return
		}
		JSON(w, http.StatusOK, page)
	}
}

func (h *Handler) TrashPages() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		var pages []model.Page
		err := h.db.SelectContext(r.Context(), &pages,
			`SELECT id, workspace_id, parent_page_id, title, icon_emoji, content_type,
					created_at, updated_at, deleted_at
			 FROM pages WHERE workspace_id = $1 AND is_deleted = true
			 ORDER BY deleted_at DESC`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list trash")
			return
		}
		if pages == nil {
			pages = []model.Page{}
		}
		JSON(w, http.StatusOK, pages)
	}
}

func (h *Handler) PermanentDeletePage() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		pageID, err := uuid.Parse(chi.URLParam(r, "pageID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid page ID")
			return
		}
		_, err = h.db.ExecContext(r.Context(),
			"DELETE FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = true",
			pageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to permanently delete page")
			return
		}
		JSON(w, http.StatusOK, map[string]string{"message": "page permanently deleted"})
	}
}

func (h *Handler) EmptyTrash() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		_, err := h.db.ExecContext(r.Context(),
			"DELETE FROM pages WHERE workspace_id = $1 AND is_deleted = true",
			wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to empty trash")
			return
		}
		JSON(w, http.StatusOK, map[string]string{"message": "trash emptied"})
	}
}

func paginationParams(r *http.Request) (page, perPage int) {
	page, _ = strconv.Atoi(r.URL.Query().Get("page"))
	perPage, _ = strconv.Atoi(r.URL.Query().Get("per_page"))
	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 100 {
		perPage = 50
	}
	return
}
