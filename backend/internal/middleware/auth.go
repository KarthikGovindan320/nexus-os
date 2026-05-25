package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/nexusos/backend/internal/auth"
)

type contextKey string

const (
	UserIDKey      contextKey = "user_id"
	UserEmailKey   contextKey = "user_email"
	WorkspaceIDKey contextKey = "workspace_id"
	MemberRoleKey  contextKey = "member_role"
)

func Auth(jwt *auth.JWTService) func(http.Handler) http.Handler {
	return authMiddleware(jwt, false)
}

func AuthWS(jwt *auth.JWTService) func(http.Handler) http.Handler {
	return authMiddleware(jwt, true)
}

func authMiddleware(jwt *auth.JWTService, allowQueryToken bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var tokenStr string
			header := r.Header.Get("Authorization")
			if header != "" {
				parts := strings.SplitN(header, " ", 2)
				if len(parts) != 2 || !strings.EqualFold(parts[0], "bearer") {
					http.Error(w, `{"error":"invalid authorization format"}`, http.StatusUnauthorized)
					return
				}
				tokenStr = parts[1]
			} else if allowQueryToken {
				tokenStr = strings.TrimSpace(r.URL.Query().Get("token"))
			}

			if tokenStr == "" {
				http.Error(w, `{"error":"missing authorization header"}`, http.StatusUnauthorized)
				return
			}

			claims, err := jwt.ValidateToken(tokenStr)
			if err != nil {
				http.Error(w, `{"error":"invalid or expired token"}`, http.StatusUnauthorized)
				return
			}

			ctx := context.WithValue(r.Context(), UserIDKey, claims.UserID)
			ctx = context.WithValue(ctx, UserEmailKey, claims.Email)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func WorkspaceMember(db *sqlx.DB) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			wsIDStr := extractParam(r, "workspaceID")
			if wsIDStr == "" {
				http.Error(w, `{"error":"workspace ID required"}`, http.StatusBadRequest)
				return
			}

			userID := GetUserID(r.Context())
			if userID == uuid.Nil {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}

			var wsID uuid.UUID
			if parsed, parseErr := uuid.Parse(wsIDStr); parseErr == nil {
				if err := db.GetContext(r.Context(), &wsID,
					"SELECT id FROM workspaces WHERE id = $1 AND is_archived = false", parsed,
				); err != nil {
					http.Error(w, `{"error":"workspace not found"}`, http.StatusNotFound)
					return
				}
			} else {
				if err := db.GetContext(r.Context(), &wsID,
					"SELECT id FROM workspaces WHERE slug = $1 AND is_archived = false", wsIDStr,
				); err != nil {
					http.Error(w, `{"error":"workspace not found"}`, http.StatusNotFound)
					return
				}
			}

			var role string
			err := db.GetContext(r.Context(), &role,
				"SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
				wsID, userID,
			)
			if err != nil {
				http.Error(w, `{"error":"not a member of this workspace"}`, http.StatusForbidden)
				return
			}

			ctx := context.WithValue(r.Context(), WorkspaceIDKey, wsID)
			ctx = context.WithValue(ctx, MemberRoleKey, role)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRole(roles ...string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(roles))
	for _, role := range roles {
		allowed[role] = struct{}{}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role := GetMemberRole(r.Context())
			if _, ok := allowed[role]; !ok {
				w.Header().Set("Content-Type", "application/json")
				http.Error(w, `{"error":"insufficient permissions"}`, http.StatusForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func GetUserID(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(UserIDKey).(uuid.UUID)
	return id
}

func GetWorkspaceID(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(WorkspaceIDKey).(uuid.UUID)
	return id
}

func GetMemberRole(ctx context.Context) string {
	role, _ := ctx.Value(MemberRoleKey).(string)
	return role
}

func extractParam(r *http.Request, name string) string {
	return chi.URLParam(r, name)
}
