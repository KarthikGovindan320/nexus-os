package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/auth"
	"github.com/nexusos/backend/internal/config"
)

func newTestJWT(expiry time.Duration) *auth.JWTService {
	return auth.NewJWTService(&config.Config{
		SecretKey:         "test-middleware-secret-key-0123456789abcdef",
		AccessTokenExpiry: expiry,
	})
}

func TestAuthMiddlewareRejectsInvalidRequests(t *testing.T) {
	jwtSvc := newTestJWT(15 * time.Minute)
	expiredSvc := newTestJWT(-1 * time.Minute)
	expiredToken, err := expiredSvc.GenerateAccessToken(uuid.New(), "old@nexus.dev")
	if err != nil {
		t.Fatalf("GenerateAccessToken failed: %v", err)
	}

	cases := []struct {
		name   string
		header string
	}{
		{name: "missing header", header: ""},
		{name: "non-bearer scheme", header: "Basic dXNlcjpwYXNz"},
		{name: "missing token value", header: "Bearer"},
		{name: "garbage token", header: "Bearer invalid.token.here"},
		{name: "expired token", header: "Bearer " + expiredToken},
	}

	handler := Auth(jwtSvc)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("next handler must not be called for unauthorized request")
	}))

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
			if tc.header != "" {
				req.Header.Set("Authorization", tc.header)
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("expected 401, got %d (%s)", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestAuthMiddlewareSetsUserContext(t *testing.T) {
	jwtSvc := newTestJWT(15 * time.Minute)
	userID := uuid.New()
	email := "maya@chen.dev"

	token, err := jwtSvc.GenerateAccessToken(userID, email)
	if err != nil {
		t.Fatalf("GenerateAccessToken failed: %v", err)
	}

	var gotID uuid.UUID
	var gotEmail string

	handler := Auth(jwtSvc)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotID = GetUserID(r.Context())
		gotEmail, _ = r.Context().Value(UserEmailKey).(string)
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	req.Header.Set("Authorization", "bearer "+token)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if gotID != userID {
		t.Fatalf("expected context userID %s, got %s", userID, gotID)
	}
	if gotEmail != email {
		t.Fatalf("expected context email %q, got %q", email, gotEmail)
	}
}

func TestContextGetters(t *testing.T) {
	empty := context.Background()
	if GetUserID(empty) != uuid.Nil {
		t.Fatalf("expected Nil user ID from empty context")
	}
	if GetWorkspaceID(empty) != uuid.Nil {
		t.Fatalf("expected Nil workspace ID from empty context")
	}
	if GetMemberRole(empty) != "" {
		t.Fatalf("expected empty role from empty context")
	}

	wsID := uuid.New()
	ctx := context.WithValue(empty, WorkspaceIDKey, wsID)
	ctx = context.WithValue(ctx, MemberRoleKey, "owner")
	if GetWorkspaceID(ctx) != wsID {
		t.Fatalf("expected workspace ID %s, got %s", wsID, GetWorkspaceID(ctx))
	}
	if GetMemberRole(ctx) != "owner" {
		t.Fatalf("expected role owner, got %q", GetMemberRole(ctx))
	}
}
