package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/nexusos/backend/internal/config"
)

func TestJSONHelper(t *testing.T) {
	rec := httptest.NewRecorder()
	JSON(rec, http.StatusCreated, map[string]string{"id": "123"})

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("expected application/json, got %q", ct)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to decode JSON response: %v", err)
	}
	if body["id"] != "123" {
		t.Fatalf("expected id=123, got %q", body["id"])
	}
}

func TestErrorHelper(t *testing.T) {
	rec := httptest.NewRecorder()
	Error(rec, http.StatusBadRequest, "invalid input")

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to decode error JSON: %v", err)
	}
	if body["error"] != "invalid input" {
		t.Fatalf("expected error message 'invalid input', got %q", body["error"])
	}
}

func TestDecodeHelper(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"title":"hello"}`))
	var dst struct {
		Title string `json:"title"`
	}
	if err := decode(req, &dst); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if dst.Title != "hello" {
		t.Fatalf("expected title 'hello', got %q", dst.Title)
	}
}

func TestHealthHandlerWithNilDB(t *testing.T) {
	h := &Handler{}
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()

	h.Health()(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when db is nil, got %d", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if body["status"] != "unhealthy" || body["database"] != "disconnected" {
		t.Fatalf("unexpected health payload: %#v", body)
	}
}

func TestCheckWSOrigin(t *testing.T) {
	h := &Handler{
		config: &config.Config{
			AllowedOrigins: []string{"http://localhost:3000", "https://nexusos.example.com"},
		},
	}

	reqAllowed := httptest.NewRequest(http.MethodGet, "/api/v1/ws", nil)
	reqAllowed.Header.Set("Origin", "http://localhost:3000")
	if !h.checkWSOrigin(reqAllowed) {
		t.Fatal("expected allowed origin to pass")
	}

	reqNoOrigin := httptest.NewRequest(http.MethodGet, "/api/v1/ws", nil)
	if !h.checkWSOrigin(reqNoOrigin) {
		t.Fatal("expected empty origin (non-browser client) to pass")
	}

	reqDenied := httptest.NewRequest(http.MethodGet, "/api/v1/ws", nil)
	reqDenied.Header.Set("Origin", "https://evil.example.com")
	if h.checkWSOrigin(reqDenied) {
		t.Fatal("expected disallowed origin to be rejected")
	}
}
