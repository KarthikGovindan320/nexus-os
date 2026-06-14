package handler

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListWorkspaces() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		var workspaces []model.Workspace
		err := h.db.SelectContext(r.Context(), &workspaces,
			`SELECT w.* FROM workspaces w
			 JOIN workspace_members wm ON w.id = wm.workspace_id
			 WHERE wm.user_id = $1 AND w.is_archived = false
			 ORDER BY w.updated_at DESC`, userID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list workspaces")
			return
		}
		if workspaces == nil {
			workspaces = []model.Workspace{}
		}
		JSON(w, http.StatusOK, workspaces)
	}
}

func (h *Handler) CreateWorkspace() http.HandlerFunc {
	type request struct {
		Name        string  `json:"name"`
		Description *string `json:"description"`
		IconEmoji   *string `json:"icon_emoji"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Name == "" {
			Error(w, http.StatusBadRequest, "name is required")
			return
		}

		slug := generateSlug(req.Name)

		tx, err := h.db.BeginTxx(r.Context(), nil)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer tx.Rollback()

		var ws model.Workspace
		err = tx.GetContext(r.Context(), &ws,
			`INSERT INTO workspaces (name, slug, description, icon_emoji, owner_id)
			 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
			req.Name, slug, req.Description, req.IconEmoji, userID,
		)
		if err != nil {
			if strings.Contains(err.Error(), "unique") || strings.Contains(err.Error(), "duplicate") {
				Error(w, http.StatusConflict, "workspace slug already exists")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to create workspace")
			return
		}

		_, err = tx.ExecContext(r.Context(),
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			 VALUES ($1, $2, 'owner')`,
			ws.ID, userID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to add owner as member")
			return
		}

		if err := tx.Commit(); err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusCreated, ws)
	}
}

func (h *Handler) GetWorkspace() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		var ws model.Workspace
		err := h.db.GetContext(r.Context(), &ws,
			"SELECT * FROM workspaces WHERE id = $1", wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "workspace not found")
			return
		}
		JSON(w, http.StatusOK, ws)
	}
}

func (h *Handler) UpdateWorkspace() http.HandlerFunc {
	type request struct {
		Name        *string `json:"name"`
		Description *string `json:"description"`
		IconEmoji   *string `json:"icon_emoji"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		role := middleware.GetMemberRole(r.Context())
		if role != model.RoleOwner {
			Error(w, http.StatusForbidden, "only the owner can update workspace settings")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var ws model.Workspace
		err := h.db.GetContext(r.Context(), &ws,
			`UPDATE workspaces SET
				name = COALESCE($2, name),
				description = COALESCE($3, description),
				icon_emoji = COALESCE($4, icon_emoji)
			 WHERE id = $1 RETURNING *`,
			wsID, req.Name, req.Description, req.IconEmoji,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to update workspace")
			return
		}
		JSON(w, http.StatusOK, ws)
	}
}

func (h *Handler) DeleteWorkspace() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		role := middleware.GetMemberRole(r.Context())
		if role != model.RoleOwner {
			Error(w, http.StatusForbidden, "only the owner can delete this workspace")
			return
		}
		h.db.ExecContext(r.Context(),
			"UPDATE workspaces SET is_archived = true WHERE id = $1", wsID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "workspace archived"})
	}
}

func (h *Handler) ListMembers() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		var members []model.MemberWithUser
		err := h.db.SelectContext(r.Context(), &members,
			`SELECT wm.*, u.email, u.username, u.display_name, u.avatar_url, u.avatar_color
			 FROM workspace_members wm
			 JOIN users u ON wm.user_id = u.id
			 WHERE wm.workspace_id = $1
			 ORDER BY wm.joined_at`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list members")
			return
		}
		if members == nil {
			members = []model.MemberWithUser{}
		}
		JSON(w, http.StatusOK, members)
	}
}

func (h *Handler) InviteToWorkspace() http.HandlerFunc {
	type request struct {
		Email string `json:"email"`
		Role  string `json:"role"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		role := middleware.GetMemberRole(r.Context())
		if role == model.RoleViewer {
			Error(w, http.StatusForbidden, "viewers cannot invite members")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Email == "" {
			Error(w, http.StatusBadRequest, "email is required")
			return
		}
		if req.Role != model.RoleEditor && req.Role != model.RoleViewer {
			req.Role = model.RoleEditor
		}

		token := uuid.New().String()
		var inv model.WorkspaceInvitation
		err := h.db.GetContext(r.Context(), &inv,
			`INSERT INTO workspace_invitations (workspace_id, invited_email, invited_by_user_id, role, token, expires_at)
			 VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
			wsID, strings.ToLower(req.Email), userID, req.Role, token,
			time.Now().Add(7*24*time.Hour),
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to create invitation")
			return
		}
		JSON(w, http.StatusCreated, inv)
	}
}

func (h *Handler) AcceptInvitation() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := chi.URLParam(r, "token")
		userID := middleware.GetUserID(r.Context())

		var userEmail string
		if err := h.db.GetContext(r.Context(), &userEmail,
			"SELECT email FROM users WHERE id = $1 AND is_active = true", userID,
		); err != nil {
			Error(w, http.StatusUnauthorized, "user not found")
			return
		}

		tx, err := h.db.BeginTxx(r.Context(), nil)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer tx.Rollback()

		var inv model.WorkspaceInvitation
		err = tx.GetContext(r.Context(), &inv,
			`UPDATE workspace_invitations SET accepted_at = now()
			 WHERE token = $1 AND accepted_at IS NULL AND is_expired = false AND expires_at > now()
			 RETURNING *`,
			token,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusBadRequest, "invalid or expired invitation")
				return
			}
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		if !strings.EqualFold(strings.TrimSpace(userEmail), strings.TrimSpace(inv.InvitedEmail)) {
			Error(w, http.StatusForbidden, "this invitation was sent to a different email address")
			return
		}

		_, err = tx.ExecContext(r.Context(),
			`INSERT INTO workspace_members (workspace_id, user_id, role, invited_by_user_id)
			 VALUES ($1, $2, $3, $4)
			 ON CONFLICT (workspace_id, user_id) DO NOTHING`,
			inv.WorkspaceID, userID, inv.Role, inv.InvitedByUserID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to add member")
			return
		}

		if err := tx.Commit(); err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"message":      "joined workspace",
			"workspace_id": inv.WorkspaceID,
		})
	}
}

func (h *Handler) RemoveMember() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		role := middleware.GetMemberRole(r.Context())
		if role != model.RoleOwner {
			Error(w, http.StatusForbidden, "only the owner can remove members")
			return
		}

		targetUserID, err := uuid.Parse(chi.URLParam(r, "userID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid user ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 AND role != 'owner'",
			wsID, targetUserID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "member removed"})
	}
}

func (h *Handler) UpdateMemberRole() http.HandlerFunc {
	type request struct {
		Role string `json:"role"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		currentUserID := middleware.GetUserID(r.Context())
		role := middleware.GetMemberRole(r.Context())
		if role != model.RoleOwner {
			Error(w, http.StatusForbidden, "only the owner can change roles")
			return
		}

		targetUserID, err := uuid.Parse(chi.URLParam(r, "userID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid user ID")
			return
		}
		if targetUserID == currentUserID {
			Error(w, http.StatusBadRequest, "cannot change your own role")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Role != model.RoleEditor && req.Role != model.RoleViewer {
			Error(w, http.StatusBadRequest, "role must be editor or viewer")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2 AND role != 'owner'",
			wsID, targetUserID, req.Role,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "role updated"})
	}
}

func generateSlug(name string) string {
	slug := strings.ToLower(name)
	slug = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == ' ' {
			return r
		}
		return -1
	}, slug)
	slug = strings.Join(strings.Fields(slug), "-")
	if slug == "" {
		slug = "workspace"
	}
	return slug + "-" + uuid.New().String()[:8]
}
