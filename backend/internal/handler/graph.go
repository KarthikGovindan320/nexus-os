package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) GetGraph() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var nodes []model.GraphNode
		err := h.db.SelectContext(r.Context(), &nodes,
			`SELECT * FROM graph_nodes WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY created_at`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to load graph nodes")
			return
		}
		if nodes == nil {
			nodes = []model.GraphNode{}
		}

		var edges []model.GraphEdge
		err = h.db.SelectContext(r.Context(), &edges,
			`SELECT * FROM graph_edges WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY created_at`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to load graph edges")
			return
		}
		if edges == nil {
			edges = []model.GraphEdge{}
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"nodes": nodes,
			"edges": edges,
		})
	}
}

func (h *Handler) ListGraphNodes() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		entityType := r.URL.Query().Get("entity_type")

		query := `SELECT * FROM graph_nodes WHERE workspace_id = $1 AND is_deleted = false`
		args := []interface{}{wsID}
		argIdx := 2

		if entityType != "" {
			query += " AND entity_type = $" + itoa(argIdx)
			args = append(args, entityType)
		}
		query += " ORDER BY label"

		var nodes []model.GraphNode
		err := h.db.SelectContext(r.Context(), &nodes, query, args...)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list graph nodes")
			return
		}
		if nodes == nil {
			nodes = []model.GraphNode{}
		}
		JSON(w, http.StatusOK, nodes)
	}
}

func (h *Handler) CreateGraphEdge() http.HandlerFunc {
	type request struct {
		SourceNodeID uuid.UUID        `json:"source_node_id"`
		TargetNodeID uuid.UUID        `json:"target_node_id"`
		EdgeType     string           `json:"edge_type"`
		Origin       string           `json:"origin"`
		Confidence   *float32         `json:"confidence"`
		Metadata     *json.RawMessage `json:"metadata"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.EdgeType == "" {
			Error(w, http.StatusBadRequest, "edge_type is required")
			return
		}
		if req.Origin == "" {
			req.Origin = model.EdgeOriginExplicit
		}

		var edge model.GraphEdge
		err := h.db.GetContext(r.Context(), &edge,
			`INSERT INTO graph_edges (workspace_id, source_node_id, target_node_id, edge_type, origin, confidence, created_by_user_id, metadata)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
			wsID, req.SourceNodeID, req.TargetNodeID, req.EdgeType, req.Origin,
			req.Confidence, userID, req.Metadata,
		)
		if err != nil {
			h.logger.Error("create graph edge", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create edge")
			return
		}
		JSON(w, http.StatusCreated, edge)
	}
}

func (h *Handler) DeleteGraphEdge() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		edgeID, err := uuid.Parse(chi.URLParam(r, "edgeID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid edge ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE graph_edges SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			edgeID, wsID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "edge deleted"})
	}
}

func (h *Handler) SyncGraph() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var created int

		type entity struct {
			ID    uuid.UUID `db:"id"`
			Title string    `db:"title"`
		}

		var pages []entity
		h.db.SelectContext(r.Context(), &pages,
			"SELECT id, title FROM pages WHERE workspace_id = $1 AND is_deleted = false", wsID,
		)
		for _, p := range pages {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'page' AND entity_id = $2 AND is_deleted = false)",
				wsID, p.ID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'page', $2, $3)`,
					wsID, p.ID, p.Title,
				)
				created++
			}
		}

		var tasks []entity
		h.db.SelectContext(r.Context(), &tasks,
			"SELECT id, title FROM tasks WHERE workspace_id = $1 AND is_deleted = false", wsID,
		)
		for _, t := range tasks {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'task' AND entity_id = $2 AND is_deleted = false)",
				wsID, t.ID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'task', $2, $3)`,
					wsID, t.ID, t.Title,
				)
				created++
			}
		}

		var decisions []entity
		h.db.SelectContext(r.Context(), &decisions,
			"SELECT id, title FROM decisions WHERE workspace_id = $1 AND is_deleted = false", wsID,
		)
		for _, d := range decisions {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'decision' AND entity_id = $2 AND is_deleted = false)",
				wsID, d.ID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'decision', $2, $3)`,
					wsID, d.ID, d.Title,
				)
				created++
			}
		}

		var workflows []entity
		h.db.SelectContext(r.Context(), &workflows,
			"SELECT id, title FROM workflows WHERE workspace_id = $1 AND is_deleted = false", wsID,
		)
		for _, wf := range workflows {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'workflow' AND entity_id = $2 AND is_deleted = false)",
				wsID, wf.ID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'workflow', $2, $3)`,
					wsID, wf.ID, wf.Title,
				)
				created++
			}
		}

		type memberEntity struct {
			UserID      uuid.UUID `db:"user_id"`
			DisplayName string    `db:"display_name"`
		}
		var members []memberEntity
		h.db.SelectContext(r.Context(), &members,
			`SELECT wm.user_id, u.display_name FROM workspace_members wm
			 JOIN users u ON u.id = wm.user_id
			 WHERE wm.workspace_id = $1`, wsID,
		)
		for _, m := range members {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'user' AND entity_id = $2 AND is_deleted = false)",
				wsID, m.UserID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'user', $2, $3)`,
					wsID, m.UserID, m.DisplayName,
				)
				created++
			}
		}

		var whiteboards []entity
		h.db.SelectContext(r.Context(), &whiteboards,
			"SELECT id, title FROM whiteboards WHERE workspace_id = $1 AND is_deleted = false", wsID,
		)
		for _, wb := range whiteboards {
			var exists bool
			h.db.GetContext(r.Context(), &exists,
				"SELECT EXISTS(SELECT 1 FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'whiteboard' AND entity_id = $2 AND is_deleted = false)",
				wsID, wb.ID,
			)
			if !exists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label) VALUES ($1, 'whiteboard', $2, $3)`,
					wsID, wb.ID, wb.Title,
				)
				created++
			}
		}

		type childPage struct {
			ID       uuid.UUID  `db:"id"`
			ParentID *uuid.UUID `db:"parent_id"`
		}
		var childPages []childPage
		h.db.SelectContext(r.Context(), &childPages,
			"SELECT id, parent_id FROM pages WHERE workspace_id = $1 AND parent_id IS NOT NULL AND is_deleted = false",
			wsID,
		)

		edgesCreated := 0
		for _, cp := range childPages {
			if cp.ParentID == nil {
				continue
			}
			var parentNodeID, childNodeID uuid.UUID
			err1 := h.db.GetContext(r.Context(), &parentNodeID,
				"SELECT id FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'page' AND entity_id = $2 AND is_deleted = false",
				wsID, *cp.ParentID,
			)
			err2 := h.db.GetContext(r.Context(), &childNodeID,
				"SELECT id FROM graph_nodes WHERE workspace_id = $1 AND entity_type = 'page' AND entity_id = $2 AND is_deleted = false",
				wsID, cp.ID,
			)
			if err1 != nil || err2 != nil {
				continue
			}
			var edgeExists bool
			h.db.GetContext(r.Context(), &edgeExists,
				`SELECT EXISTS(SELECT 1 FROM graph_edges WHERE workspace_id = $1
				 AND source_node_id = $2 AND target_node_id = $3 AND is_deleted = false)`,
				wsID, parentNodeID, childNodeID,
			)
			if !edgeExists {
				h.db.ExecContext(r.Context(),
					`INSERT INTO graph_edges (workspace_id, source_node_id, target_node_id, edge_type, origin, created_by_user_id)
					 VALUES ($1, $2, $3, 'parent_child', $4, $5)`,
					wsID, parentNodeID, childNodeID, model.EdgeOriginStructural, userID,
				)
				edgesCreated++
			}
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"nodes_created": created,
			"edges_created": edgesCreated,
		})
	}
}

func (h *Handler) CreateGraphNode() http.HandlerFunc {
	type request struct {
		Label      string `json:"label"`
		EntityType string `json:"entity_type"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var req request
		if err := decode(r, &req); err != nil || req.Label == "" {
			Error(w, http.StatusBadRequest, "label is required")
			return
		}
		if req.EntityType == "" {
			req.EntityType = "concept"
		}

		entityID := uuid.New()
		var node model.GraphNode
		err := h.db.GetContext(r.Context(), &node,
			`INSERT INTO graph_nodes (workspace_id, entity_type, entity_id, label)
			 VALUES ($1, $2, $3, $4) RETURNING *`,
			wsID, req.EntityType, entityID, req.Label,
		)
		if err != nil {
			h.logger.Error("create graph node", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create node")
			return
		}
		JSON(w, http.StatusCreated, node)
	}
}

func (h *Handler) DeleteGraphNode() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		nodeID, err := uuid.Parse(chi.URLParam(r, "nodeID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid node ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE graph_nodes SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			nodeID, wsID,
		)
		h.db.ExecContext(r.Context(),
			`UPDATE graph_edges SET is_deleted = true
			 WHERE workspace_id = $1 AND (source_node_id = $2 OR target_node_id = $2)`,
			wsID, nodeID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "node deleted"})
	}
}

func (h *Handler) GetNeighbors() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		nodeID, err := uuid.Parse(chi.URLParam(r, "nodeID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid node ID")
			return
		}

		type neighbor struct {
			model.GraphNode
			EdgeType  string `db:"edge_type" json:"edge_type"`
			Direction string `json:"direction"`
		}

		var outgoing []neighbor
		h.db.SelectContext(r.Context(), &outgoing,
			`SELECT n.*, e.edge_type
			 FROM graph_edges e
			 JOIN graph_nodes n ON n.id = e.target_node_id
			 WHERE e.workspace_id = $1 AND e.source_node_id = $2
			   AND e.is_deleted = false AND n.is_deleted = false`,
			wsID, nodeID,
		)
		for i := range outgoing {
			outgoing[i].Direction = "outgoing"
		}

		var incoming []neighbor
		h.db.SelectContext(r.Context(), &incoming,
			`SELECT n.*, e.edge_type
			 FROM graph_edges e
			 JOIN graph_nodes n ON n.id = e.source_node_id
			 WHERE e.workspace_id = $1 AND e.target_node_id = $2
			   AND e.is_deleted = false AND n.is_deleted = false`,
			wsID, nodeID,
		)
		for i := range incoming {
			incoming[i].Direction = "incoming"
		}

		all := append(outgoing, incoming...)
		if all == nil {
			all = []neighbor{}
		}
		JSON(w, http.StatusOK, all)
	}
}
