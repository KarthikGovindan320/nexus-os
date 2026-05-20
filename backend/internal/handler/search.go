package handler

import (
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
)

type searchResult struct {
	ID         uuid.UUID `json:"id"`
	EntityType string    `json:"entity_type"`
	Title      string    `json:"title"`
	Snippet    string    `json:"snippet"`
	Rank       float64   `json:"rank"`
	UpdatedAt  time.Time `json:"updated_at"`
}

func (h *Handler) Search() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		q := r.URL.Query().Get("q")
		if q == "" {
			JSON(w, http.StatusOK, []searchResult{})
			return
		}

		var results []searchResult
		err := h.db.SelectContext(r.Context(), &results,
			`SELECT id, 'page' AS entity_type, title,
				ts_headline('english', coalesce(content_text, ''), plainto_tsquery('english', $2),
					'MaxWords=30, MinWords=15, StartSel=<<, StopSel=>>') AS snippet,
				ts_rank(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content_text, '')),
					plainto_tsquery('english', $2)) AS rank,
				updated_at
			 FROM pages
			 WHERE workspace_id = $1 AND is_deleted = false
			   AND to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content_text, ''))
			       @@ plainto_tsquery('english', $2)
			 UNION ALL
			 SELECT id, 'task' AS entity_type, title,
				ts_headline('english', coalesce(description, ''), plainto_tsquery('english', $2),
					'MaxWords=30, MinWords=15, StartSel=<<, StopSel=>>') AS snippet,
				ts_rank(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')),
					plainto_tsquery('english', $2)) AS rank,
				updated_at
			 FROM tasks
			 WHERE workspace_id = $1 AND is_deleted = false
			   AND to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
			       @@ plainto_tsquery('english', $2)
			 ORDER BY rank DESC
			 LIMIT 50`,
			wsID, q,
		)
		if err != nil {
			h.logger.Error("search", "error", err)
			Error(w, http.StatusInternalServerError, "search failed")
			return
		}
		if results == nil {
			results = []searchResult{}
		}
		JSON(w, http.StatusOK, results)
	}
}
