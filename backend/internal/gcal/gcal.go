package gcal

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
	"google.golang.org/api/calendar/v3"
	"google.golang.org/api/option"

	"github.com/nexusos/backend/internal/config"
)

type Service struct {
	oauthConfig *oauth2.Config
	db          *sqlx.DB
	logger      *slog.Logger
}

type StoredToken struct {
	ID           uuid.UUID `db:"id"`
	UserID       uuid.UUID `db:"user_id"`
	AccessToken  string    `db:"access_token"`
	RefreshToken string    `db:"refresh_token"`
	TokenType    string    `db:"token_type"`
	Expiry       time.Time `db:"expiry"`
}

func NewService(cfg *config.Config, db *sqlx.DB, logger *slog.Logger) *Service {
	oauthCfg := &oauth2.Config{
		ClientID:     cfg.GoogleClientID,
		ClientSecret: cfg.GoogleClientSecret,
		RedirectURL:  cfg.GoogleRedirectURL,
		Scopes:       []string{calendar.CalendarEventsScope},
		Endpoint:     google.Endpoint,
	}
	return &Service{
		oauthConfig: oauthCfg,
		db:          db,
		logger:      logger,
	}
}

func (s *Service) IsConfigured() bool {
	return s.oauthConfig.ClientID != "" && s.oauthConfig.ClientSecret != ""
}

func (s *Service) AuthURL(state string) string {
	return s.oauthConfig.AuthCodeURL(state, oauth2.AccessTypeOffline, oauth2.ApprovalForce)
}

func (s *Service) ExchangeCode(ctx context.Context, code string) (*oauth2.Token, error) {
	return s.oauthConfig.Exchange(ctx, code)
}

func (s *Service) SaveToken(ctx context.Context, userID uuid.UUID, token *oauth2.Token) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO google_calendar_tokens (user_id, access_token, refresh_token, token_type, expiry)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (user_id) DO UPDATE SET
			access_token = $2,
			refresh_token = COALESCE(NULLIF($3, ''), google_calendar_tokens.refresh_token),
			token_type = $4,
			expiry = $5,
			updated_at = now()`,
		userID, token.AccessToken, token.RefreshToken, token.TokenType, token.Expiry,
	)
	return err
}

func (s *Service) GetToken(ctx context.Context, userID uuid.UUID) (*oauth2.Token, error) {
	var stored StoredToken
	err := s.db.GetContext(ctx, &stored,
		"SELECT * FROM google_calendar_tokens WHERE user_id = $1", userID,
	)
	if err != nil {
		return nil, err
	}
	return &oauth2.Token{
		AccessToken:  stored.AccessToken,
		RefreshToken: stored.RefreshToken,
		TokenType:    stored.TokenType,
		Expiry:       stored.Expiry,
	}, nil
}

func (s *Service) DeleteToken(ctx context.Context, userID uuid.UUID) error {
	_, err := s.db.ExecContext(ctx,
		"DELETE FROM google_calendar_tokens WHERE user_id = $1", userID,
	)
	return err
}

func (s *Service) HasToken(ctx context.Context, userID uuid.UUID) bool {
	var count int
	s.db.GetContext(ctx, &count, "SELECT count(*) FROM google_calendar_tokens WHERE user_id = $1", userID)
	return count > 0
}

func (s *Service) getCalendarService(ctx context.Context, userID uuid.UUID) (*calendar.Service, error) {
	token, err := s.GetToken(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("no google token for user: %w", err)
	}

	tokenSource := s.oauthConfig.TokenSource(ctx, token)

	// Refresh if expired and save new token
	newToken, err := tokenSource.Token()
	if err != nil {
		return nil, fmt.Errorf("token refresh failed: %w", err)
	}
	if newToken.AccessToken != token.AccessToken {
		s.SaveToken(ctx, userID, newToken)
	}

	calSvc, err := calendar.NewService(ctx, option.WithTokenSource(tokenSource))
	if err != nil {
		return nil, fmt.Errorf("failed to create calendar service: %w", err)
	}
	return calSvc, nil
}

func (s *Service) CreateMeetingEvent(ctx context.Context, userID uuid.UUID, meeting MeetingEventData) (string, error) {
	calSvc, err := s.getCalendarService(ctx, userID)
	if err != nil {
		return "", err
	}

	event := &calendar.Event{
		Summary:     meeting.Title,
		Description: meeting.Description,
		Start: &calendar.EventDateTime{
			DateTime: meeting.StartTime.Format(time.RFC3339),
			TimeZone: "UTC",
		},
		End: &calendar.EventDateTime{
			DateTime: meeting.StartTime.Add(meeting.Duration).Format(time.RFC3339),
			TimeZone: "UTC",
		},
		Reminders: &calendar.EventReminders{
			UseDefault: false,
			Overrides: []*calendar.EventReminder{
				{Method: "popup", Minutes: 15},
			},
			ForceSendFields: []string{"UseDefault"},
		},
	}

	created, err := calSvc.Events.Insert("primary", event).Do()
	if err != nil {
		return "", fmt.Errorf("failed to create calendar event: %w", err)
	}
	return created.Id, nil
}

func (s *Service) UpdateMeetingEvent(ctx context.Context, userID uuid.UUID, googleEventID string, meeting MeetingEventData) error {
	calSvc, err := s.getCalendarService(ctx, userID)
	if err != nil {
		return err
	}

	event := &calendar.Event{
		Summary:     meeting.Title,
		Description: meeting.Description,
		Start: &calendar.EventDateTime{
			DateTime: meeting.StartTime.Format(time.RFC3339),
			TimeZone: "UTC",
		},
		End: &calendar.EventDateTime{
			DateTime: meeting.StartTime.Add(meeting.Duration).Format(time.RFC3339),
			TimeZone: "UTC",
		},
	}

	_, err = calSvc.Events.Update("primary", googleEventID, event).Do()
	return err
}

func (s *Service) DeleteEvent(ctx context.Context, userID uuid.UUID, googleEventID string) error {
	calSvc, err := s.getCalendarService(ctx, userID)
	if err != nil {
		return err
	}
	return calSvc.Events.Delete("primary", googleEventID).Do()
}

func (s *Service) CreateTaskEvent(ctx context.Context, userID uuid.UUID, task TaskEventData) (string, error) {
	calSvc, err := s.getCalendarService(ctx, userID)
	if err != nil {
		return "", err
	}

	event := &calendar.Event{
		Summary:     fmt.Sprintf("[Task] %s", task.Title),
		Description: fmt.Sprintf("Priority: %s\nStatus: %s", task.Priority, task.Status),
		Start: &calendar.EventDateTime{
			Date: task.DueDate.Format("2006-01-02"),
		},
		End: &calendar.EventDateTime{
			Date: task.DueDate.AddDate(0, 0, 1).Format("2006-01-02"),
		},
		Reminders: &calendar.EventReminders{
			UseDefault: false,
			Overrides: []*calendar.EventReminder{
				{Method: "popup", Minutes: 60},
			},
			ForceSendFields: []string{"UseDefault"},
		},
	}

	created, err := calSvc.Events.Insert("primary", event).Do()
	if err != nil {
		return "", fmt.Errorf("failed to create task event: %w", err)
	}
	return created.Id, nil
}

func (s *Service) UpdateTaskEvent(ctx context.Context, userID uuid.UUID, googleEventID string, task TaskEventData) error {
	calSvc, err := s.getCalendarService(ctx, userID)
	if err != nil {
		return err
	}

	event := &calendar.Event{
		Summary:     fmt.Sprintf("[Task] %s", task.Title),
		Description: fmt.Sprintf("Priority: %s\nStatus: %s", task.Priority, task.Status),
		Start: &calendar.EventDateTime{
			Date: task.DueDate.Format("2006-01-02"),
		},
		End: &calendar.EventDateTime{
			Date: task.DueDate.AddDate(0, 0, 1).Format("2006-01-02"),
		},
	}

	_, err = calSvc.Events.Update("primary", googleEventID, event).Do()
	return err
}

type MeetingEventData struct {
	Title       string
	Description string
	StartTime   time.Time
	Duration    time.Duration
}

type TaskEventData struct {
	Title    string
	Priority string
	Status   string
	DueDate  time.Time
}
