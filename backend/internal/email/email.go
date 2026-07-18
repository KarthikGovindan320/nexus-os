package email

import (
	"fmt"
	"log/slog"

	"github.com/nexusos/backend/internal/config"
	mail "github.com/wneessen/go-mail"
)

type Service struct {
	host     string
	port     int
	user     string
	password string
	from     string
	enabled  bool
	logger   *slog.Logger
}

func NewService(cfg *config.Config, logger *slog.Logger) *Service {
	return &Service{
		host:     cfg.SMTPHost,
		port:     cfg.SMTPPort,
		user:     cfg.SMTPUser,
		password: cfg.SMTPPassword,
		from:     cfg.SMTPFrom,
		enabled:  cfg.SMTPEnabled,
		logger:   logger,
	}
}

func (s *Service) Send(to []string, subject, htmlBody string) error {
	if !s.enabled || len(to) == 0 {
		s.logger.Debug("email skipped", "enabled", s.enabled, "recipients", len(to))
		return nil
	}

	msg := mail.NewMsg()
	if err := msg.From(s.from); err != nil {
		return fmt.Errorf("set from: %w", err)
	}
	if err := msg.To(to...); err != nil {
		return fmt.Errorf("set to: %w", err)
	}
	msg.Subject(subject)
	msg.SetBodyString(mail.TypeTextHTML, htmlBody)

	tlsPolicy := mail.NoTLS
	if s.user != "" {
		tlsPolicy = mail.TLSOpportunistic
	}
	opts := []mail.Option{
		mail.WithPort(s.port),
		mail.WithTLSPortPolicy(tlsPolicy),
	}
	if s.user != "" {
		opts = append(opts, mail.WithSMTPAuth(mail.SMTPAuthPlain), mail.WithUsername(s.user), mail.WithPassword(s.password))
	}

	client, err := mail.NewClient(s.host, opts...)
	if err != nil {
		return fmt.Errorf("create mail client: %w", err)
	}

	if err := client.DialAndSend(msg); err != nil {
		return fmt.Errorf("send email: %w", err)
	}

	s.logger.Info("email sent", "to", to, "subject", subject)
	return nil
}
