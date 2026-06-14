package handler

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/auth"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func hashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

var avatarColors = []string{"#7C5CFC", "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8"}

func (h *Handler) CheckUsername() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		username := strings.TrimSpace(strings.ToLower(r.URL.Query().Get("username")))
		if username == "" {
			Error(w, http.StatusBadRequest, "username is required")
			return
		}

		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM users WHERE username = $1)", username,
		); err != nil {
			h.logger.Error("check username", "error", err)
			Error(w, http.StatusInternalServerError, "failed to check username")
			return
		}
		JSON(w, http.StatusOK, map[string]interface{}{
			"username":  username,
			"available": !exists,
		})
	}
}

func (h *Handler) Register() http.HandlerFunc {
	type request struct {
		Email       string `json:"email"`
		Username    string `json:"username"`
		DisplayName string `json:"display_name"`
		Password    string `json:"password"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		req.Email = strings.TrimSpace(strings.ToLower(req.Email))
		req.Username = strings.TrimSpace(strings.ToLower(req.Username))
		if req.Email == "" || req.Username == "" || req.Password == "" {
			Error(w, http.StatusBadRequest, "email, username, and password are required")
			return
		}
		if len(req.Password) < 8 {
			Error(w, http.StatusBadRequest, "password must be at least 8 characters")
			return
		}
		if req.DisplayName == "" {
			req.DisplayName = req.Username
		}

		hash, err := auth.HashPassword(req.Password)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		color := avatarColors[time.Now().UnixNano()%int64(len(avatarColors))]

		var user model.User
		err = h.db.GetContext(r.Context(), &user,
			`INSERT INTO users (email, username, display_name, password_hash, avatar_color)
			 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
			req.Email, req.Username, req.DisplayName, hash, color,
		)
		if err != nil {
			if strings.Contains(err.Error(), "unique") || strings.Contains(err.Error(), "duplicate") {
				Error(w, http.StatusConflict, "email or username already taken")
				return
			}
			h.logger.Error("register: insert user", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create user")
			return
		}

		accessToken, err := h.jwt.GenerateAccessToken(user.ID, user.Email)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		refreshRaw := uuid.New().String()
		_, err = h.db.ExecContext(r.Context(),
			`INSERT INTO refresh_tokens (user_id, token_hash, ip_address, expires_at)
			 VALUES ($1, $2, $3, $4)`,
			user.ID, hashToken(refreshRaw), r.RemoteAddr,
			time.Now().Add(time.Duration(h.config.RefreshTokenExpiryDays)*24*time.Hour),
		)
		if err != nil {
			h.logger.Error("register: insert refresh token", "error", err)
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusCreated, map[string]interface{}{
			"user":          user,
			"access_token":  accessToken,
			"refresh_token": refreshRaw,
		})
	}
}

func (h *Handler) Login() http.HandlerFunc {
	type request struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		identifier := strings.TrimSpace(strings.ToLower(req.Email))
		if identifier == "" || req.Password == "" {
			Error(w, http.StatusBadRequest, "email/username and password are required")
			return
		}

		var user model.User
		err := h.db.GetContext(r.Context(), &user,
			"SELECT * FROM users WHERE (email = $1 OR username = $1) AND is_active = true", identifier,
		)
		if err != nil {
			Error(w, http.StatusUnauthorized, "invalid credentials")
			return
		}

		if !auth.CheckPassword(req.Password, user.PasswordHash) {
			Error(w, http.StatusUnauthorized, "invalid credentials")
			return
		}

		h.db.ExecContext(r.Context(), "UPDATE users SET last_seen_at = now() WHERE id = $1", user.ID)

		accessToken, err := h.jwt.GenerateAccessToken(user.ID, user.Email)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		refreshRaw := uuid.New().String()
		_, err = h.db.ExecContext(r.Context(),
			`INSERT INTO refresh_tokens (user_id, token_hash, ip_address, expires_at)
			 VALUES ($1, $2, $3, $4)`,
			user.ID, hashToken(refreshRaw), r.RemoteAddr,
			time.Now().Add(time.Duration(h.config.RefreshTokenExpiryDays)*24*time.Hour),
		)
		if err != nil {
			h.logger.Error("login: insert refresh token", "error", err)
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"user":          user,
			"access_token":  accessToken,
			"refresh_token": refreshRaw,
		})
	}
}

func (h *Handler) RefreshToken() http.HandlerFunc {
	type request struct {
		RefreshToken string `json:"refresh_token"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if err := decode(r, &req); err != nil || req.RefreshToken == "" {
			Error(w, http.StatusBadRequest, "refresh_token is required")
			return
		}

		tokenHash := hashToken(req.RefreshToken)

		tx, err := h.db.BeginTxx(r.Context(), nil)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer tx.Rollback()

		var rt model.RefreshToken
		err = tx.GetContext(r.Context(), &rt,
			`UPDATE refresh_tokens SET is_revoked = true, last_used_at = now()
			 WHERE token_hash = $1 AND is_revoked = false AND expires_at > now()
			 RETURNING *`,
			tokenHash,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusUnauthorized, "invalid or expired refresh token")
				return
			}
			h.logger.Error("refresh token: revoke old", "error", err)
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		var user model.User
		err = tx.GetContext(r.Context(), &user,
			"SELECT * FROM users WHERE id = $1 AND is_active = true", rt.UserID,
		)
		if err != nil {
			Error(w, http.StatusUnauthorized, "user not found")
			return
		}

		accessToken, err := h.jwt.GenerateAccessToken(user.ID, user.Email)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		newRefreshRaw := uuid.New().String()
		_, err = tx.ExecContext(r.Context(),
			`INSERT INTO refresh_tokens (user_id, token_hash, ip_address, expires_at)
			 VALUES ($1, $2, $3, $4)`,
			user.ID, hashToken(newRefreshRaw), r.RemoteAddr,
			time.Now().Add(time.Duration(h.config.RefreshTokenExpiryDays)*24*time.Hour),
		)
		if err != nil {
			h.logger.Error("refresh token: insert new", "error", err)
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		if err := tx.Commit(); err != nil {
			h.logger.Error("refresh token: commit", "error", err)
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"access_token":  accessToken,
			"refresh_token": newRefreshRaw,
		})
	}
}

func (h *Handler) Logout() http.HandlerFunc {
	type request struct {
		RefreshToken string `json:"refresh_token"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if err := decode(r, &req); err != nil || req.RefreshToken == "" {
			Error(w, http.StatusBadRequest, "refresh_token is required")
			return
		}
		h.db.ExecContext(r.Context(),
			"UPDATE refresh_tokens SET is_revoked = true WHERE token_hash = $1",
			hashToken(req.RefreshToken),
		)
		JSON(w, http.StatusOK, map[string]string{"message": "logged out"})
	}
}

func (h *Handler) Me() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		var user model.User
		err := h.db.GetContext(r.Context(), &user,
			"SELECT * FROM users WHERE id = $1", userID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "user not found")
			return
		}
		JSON(w, http.StatusOK, user)
	}
}

func (h *Handler) UpdateProfile() http.HandlerFunc {
	type request struct {
		DisplayName *string `json:"display_name"`
		Username    *string `json:"username"`
		AvatarURL   *string `json:"avatar_url"`
		AvatarColor *string `json:"avatar_color"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		if req.Username != nil {
			normalized := strings.TrimSpace(strings.ToLower(*req.Username))
			if normalized == "" {
				Error(w, http.StatusBadRequest, "username cannot be empty")
				return
			}
			req.Username = &normalized
		}

		var user model.User
		err := h.db.GetContext(r.Context(), &user,
			`UPDATE users SET
				display_name = COALESCE($2, display_name),
				username = COALESCE($3, username),
				avatar_url = COALESCE($4, avatar_url),
				avatar_color = COALESCE($5, avatar_color)
			 WHERE id = $1 RETURNING *`,
			userID, req.DisplayName, req.Username, req.AvatarURL, req.AvatarColor,
		)
		if err != nil {
			if strings.Contains(err.Error(), "unique") || strings.Contains(err.Error(), "duplicate") {
				Error(w, http.StatusConflict, "username already taken")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update profile")
			return
		}
		JSON(w, http.StatusOK, user)
	}
}

func (h *Handler) ChangePassword() http.HandlerFunc {
	type request struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if len(req.NewPassword) < 8 {
			Error(w, http.StatusBadRequest, "new password must be at least 8 characters")
			return
		}

		var currentHash string
		err := h.db.GetContext(r.Context(), &currentHash,
			"SELECT password_hash FROM users WHERE id = $1", userID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "user not found")
			return
		}
		if !auth.CheckPassword(req.CurrentPassword, currentHash) {
			Error(w, http.StatusUnauthorized, "current password is incorrect")
			return
		}

		newHash, err := auth.HashPassword(req.NewPassword)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		h.db.ExecContext(r.Context(),
			"UPDATE users SET password_hash = $2 WHERE id = $1", userID, newHash,
		)

		// Revoke all refresh tokens for this user
		h.db.ExecContext(r.Context(),
			"UPDATE refresh_tokens SET is_revoked = true WHERE user_id = $1", userID,
		)

		JSON(w, http.StatusOK, map[string]string{"message": "password changed"})
	}
}

func (h *Handler) ForgotPassword() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		type request struct {
			Email string `json:"email"`
		}
		var req request
		if err := decode(r, &req); err != nil || req.Email == "" {
			Error(w, http.StatusBadRequest, "email is required")
			return
		}

		var userID uuid.UUID
		err := h.db.GetContext(r.Context(), &userID,
			"SELECT id FROM users WHERE email = $1", strings.ToLower(req.Email),
		)
		if err != nil {
			// Don't reveal if user exists
			JSON(w, http.StatusOK, map[string]string{"message": "if the email exists, a reset link has been sent"})
			return
		}

		token := uuid.New().String()
		h.db.ExecContext(r.Context(),
			`INSERT INTO password_resets (user_id, token_hash, expires_at)
			 VALUES ($1, $2, $3)`,
			userID, hashToken(token), time.Now().Add(1*time.Hour),
		)

		// In production, send email with reset link containing token
		h.logger.Info("password reset token generated", "user_id", userID)

		JSON(w, http.StatusOK, map[string]string{"message": "if the email exists, a reset link has been sent"})
	}
}

func (h *Handler) ResetPassword() http.HandlerFunc {
	type request struct {
		Token       string `json:"token"`
		NewPassword string `json:"new_password"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Token == "" || len(req.NewPassword) < 8 {
			Error(w, http.StatusBadRequest, "token and new password (min 8 chars) required")
			return
		}

		newHash, err := auth.HashPassword(req.NewPassword)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		tx, err := h.db.BeginTxx(r.Context(), nil)
		if err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer tx.Rollback()

		var userID uuid.UUID
		err = tx.GetContext(r.Context(), &userID,
			`UPDATE password_resets SET used_at = now()
			 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
			 RETURNING user_id`,
			hashToken(req.Token),
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusBadRequest, "invalid or expired reset token")
				return
			}
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		if _, err := tx.ExecContext(r.Context(),
			"UPDATE users SET password_hash = $2 WHERE id = $1",
			userID, newHash,
		); err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		if _, err := tx.ExecContext(r.Context(),
			"UPDATE refresh_tokens SET is_revoked = true WHERE user_id = $1", userID,
		); err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}
		if err := tx.Commit(); err != nil {
			Error(w, http.StatusInternalServerError, "internal error")
			return
		}

		JSON(w, http.StatusOK, map[string]string{"message": "password reset successful"})
	}
}
