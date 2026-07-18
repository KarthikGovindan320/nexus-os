package scheduler

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/robfig/cron/v3"

	"github.com/nexusos/backend/internal/email"
)

type Scheduler struct {
	cron   *cron.Cron
	db     *sqlx.DB
	email  *email.Service
	logger *slog.Logger
}

func New(db *sqlx.DB, emailSvc *email.Service, logger *slog.Logger) *Scheduler {
	return &Scheduler{
		db:     db,
		email:  emailSvc,
		logger: logger,
	}
}

func (s *Scheduler) Start() {
	s.cron = cron.New(cron.WithSeconds())
	s.cron.AddFunc("0 0 8 * * *", s.sendDailyBriefs)
	s.cron.AddFunc("0 5 8 * * *", s.sendIncompleteTaskEmails)
	s.cron.AddFunc("0 * * * * *", s.sendMeetingReminders)
	s.cron.Start()
	s.logger.Info("scheduler started", "jobs", "daily-brief@08:00, task-report@08:05, meeting-reminders@every-min")
}

func (s *Scheduler) Stop() {
	if s.cron != nil {
		s.cron.Stop()
	}
}

type workspaceInfo struct {
	ID   uuid.UUID `db:"id"`
	Name string    `db:"name"`
}

type memberEmail struct {
	Email string `db:"email"`
}

func (s *Scheduler) sendDailyBriefs() {
	ctx := context.Background()
	s.logger.Info("running daily workspace brief job")

	var workspaces []workspaceInfo
	if err := s.db.SelectContext(ctx, &workspaces, "SELECT id, name FROM workspaces WHERE is_archived = false"); err != nil {
		s.logger.Error("daily brief: list workspaces", "error", err)
		return
	}

	for _, ws := range workspaces {
		s.sendBriefForWorkspace(ctx, ws)
	}
}

func (s *Scheduler) sendBriefForWorkspace(ctx context.Context, ws workspaceInfo) {
	var emails []memberEmail
	if err := s.db.SelectContext(ctx, &emails,
		`SELECT u.email FROM workspace_members wm
		 JOIN users u ON wm.user_id = u.id
		 WHERE wm.workspace_id = $1 AND u.email != ''`, ws.ID,
	); err != nil || len(emails) == 0 {
		return
	}

	var totalPages int
	s.db.GetContext(ctx, &totalPages, "SELECT count(*) FROM pages WHERE workspace_id = $1 AND is_deleted = false", ws.ID)

	var totalTasks int
	s.db.GetContext(ctx, &totalTasks, "SELECT count(*) FROM tasks WHERE workspace_id = $1 AND is_deleted = false", ws.ID)

	var completedTasks int
	s.db.GetContext(ctx, &completedTasks, "SELECT count(*) FROM tasks WHERE workspace_id = $1 AND is_deleted = false AND status = 'done'", ws.ID)

	var totalMembers int
	s.db.GetContext(ctx, &totalMembers, "SELECT count(*) FROM workspace_members WHERE workspace_id = $1", ws.ID)

	var totalWorkflows int
	s.db.GetContext(ctx, &totalWorkflows, "SELECT count(*) FROM workflows WHERE workspace_id = $1 AND is_deleted = false", ws.ID)

	var activeWorkflows int
	s.db.GetContext(ctx, &activeWorkflows, "SELECT count(*) FROM workflows WHERE workspace_id = $1 AND is_deleted = false AND is_active = true", ws.ID)

	var stalePages int
	s.db.GetContext(ctx, &stalePages, "SELECT count(*) FROM pages WHERE workspace_id = $1 AND is_deleted = false AND updated_at < now() - interval '30 days'", ws.ID)

	var overdueTasks int
	s.db.GetContext(ctx, &overdueTasks, "SELECT count(*) FROM tasks WHERE workspace_id = $1 AND is_deleted = false AND status NOT IN ('done','cancelled') AND due_date IS NOT NULL AND due_date < now()", ws.ID)

	var meetingsToday int
	s.db.GetContext(ctx, &meetingsToday, "SELECT count(*) FROM meetings WHERE workspace_id = $1 AND is_deleted = false AND scheduled_at::date = CURRENT_DATE", ws.ID)

	type activityRow struct {
		EventType   string    `db:"event_type"`
		EntityType  string    `db:"entity_type"`
		EntityTitle *string   `db:"entity_title"`
		CreatedAt   time.Time `db:"created_at"`
	}
	var activity []activityRow
	s.db.SelectContext(ctx, &activity,
		`SELECT event_type, entity_type, entity_title, created_at
		 FROM activity_events WHERE workspace_id = $1 AND is_undone = false
		 ORDER BY created_at DESC LIMIT 10`, ws.ID,
	)

	recentActivity := make([]email.ActivitySummary, len(activity))
	for i, a := range activity {
		label := ""
		if a.EntityTitle != nil {
			label = *a.EntityTitle
		}
		recentActivity[i] = email.ActivitySummary{
			EventType:   a.EventType,
			EntityType:  a.EntityType,
			EntityLabel: label,
			TimeAgo:     timeAgo(a.CreatedAt),
		}
	}

	html := email.RenderWorkspaceBrief(email.WorkspaceBriefData{
		WorkspaceName:   ws.Name,
		Date:            time.Now().Format("Monday, January 2, 2006"),
		TotalPages:      totalPages,
		TotalTasks:      totalTasks,
		CompletedTasks:  completedTasks,
		TotalMembers:    totalMembers,
		TotalWorkflows:  totalWorkflows,
		ActiveWorkflows: activeWorkflows,
		StalePages:      stalePages,
		OverdueTasks:    overdueTasks,
		RecentActivity:  recentActivity,
		MeetingsToday:   meetingsToday,
	})

	to := make([]string, len(emails))
	for i, e := range emails {
		to[i] = e.Email
	}

	subject := fmt.Sprintf("[%s] Daily Workspace Brief — %s", ws.Name, time.Now().Format("Jan 2"))
	if err := s.email.Send(to, subject, html); err != nil {
		s.logger.Error("daily brief: send failed", "workspace", ws.Name, "error", err)
	}
}

func (s *Scheduler) sendIncompleteTaskEmails() {
	ctx := context.Background()
	s.logger.Info("running incomplete tasks email job")

	var workspaces []workspaceInfo
	if err := s.db.SelectContext(ctx, &workspaces, "SELECT id, name FROM workspaces WHERE is_archived = false"); err != nil {
		s.logger.Error("task report: list workspaces", "error", err)
		return
	}

	for _, ws := range workspaces {
		s.sendTaskReportForWorkspace(ctx, ws)
	}
}

func (s *Scheduler) sendTaskReportForWorkspace(ctx context.Context, ws workspaceInfo) {
	var emails []memberEmail
	if err := s.db.SelectContext(ctx, &emails,
		`SELECT u.email FROM workspace_members wm
		 JOIN users u ON wm.user_id = u.id
		 WHERE wm.workspace_id = $1 AND u.email != ''`, ws.ID,
	); err != nil || len(emails) == 0 {
		return
	}

	type taskRow struct {
		Title          string  `db:"title"`
		Status         string  `db:"status"`
		Priority       string  `db:"priority"`
		DueDate        *string `db:"due_date"`
		AssigneeName   *string `db:"assignee_name"`
	}

	var tasks []taskRow
	s.db.SelectContext(ctx, &tasks,
		`SELECT t.title, t.status, t.priority,
		        to_char(t.due_date, 'Mon DD') AS due_date,
		        u.display_name AS assignee_name
		 FROM tasks t
		 LEFT JOIN users u ON t.assignee_user_id = u.id
		 WHERE t.workspace_id = $1 AND t.is_deleted = false AND t.status IN ('todo','in_progress','in_review')
		 ORDER BY CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
		          t.created_at DESC`, ws.ID,
	)

	if len(tasks) == 0 {
		return
	}

	data := email.IncompleteTasksData{
		WorkspaceName: ws.Name,
		Date:          time.Now().Format("Monday, January 2, 2006"),
	}

	for _, t := range tasks {
		item := email.TaskEmailItem{
			Title:    t.Title,
			Priority: t.Priority,
		}
		if t.AssigneeName != nil {
			item.AssigneeName = *t.AssigneeName
		}
		if t.DueDate != nil {
			item.DueDate = *t.DueDate
		}
		switch t.Status {
		case "todo":
			data.TodoTasks = append(data.TodoTasks, item)
		case "in_progress":
			data.InProgressTasks = append(data.InProgressTasks, item)
		case "in_review":
			data.InReviewTasks = append(data.InReviewTasks, item)
		}
	}

	html := email.RenderIncompleteTasks(data)
	to := make([]string, len(emails))
	for i, e := range emails {
		to[i] = e.Email
	}

	subject := fmt.Sprintf("[%s] Incomplete Tasks — %s", ws.Name, time.Now().Format("Jan 2"))
	if err := s.email.Send(to, subject, html); err != nil {
		s.logger.Error("task report: send failed", "workspace", ws.Name, "error", err)
	}
}

func (s *Scheduler) sendMeetingReminders() {
	ctx := context.Background()

	// Find meetings starting between 14 and 15 minutes from now
	windowStart := time.Now().Add(14 * time.Minute)
	windowEnd := time.Now().Add(15 * time.Minute)

	type meetingRow struct {
		ID          uuid.UUID `db:"id"`
		WorkspaceID uuid.UUID `db:"workspace_id"`
		Title       string    `db:"title"`
		Mode        string    `db:"mode"`
		ScheduledAt time.Time `db:"scheduled_at"`
		AgendaItems []byte    `db:"agenda_items"`
	}

	var meetings []meetingRow
	err := s.db.SelectContext(ctx, &meetings,
		`SELECT id, workspace_id, title, mode, scheduled_at, agenda_items
		 FROM meetings
		 WHERE status = 'scheduled' AND is_deleted = false
		   AND scheduled_at >= $1 AND scheduled_at < $2`,
		windowStart, windowEnd,
	)
	if err != nil {
		s.logger.Error("meeting reminders: query", "error", err)
		return
	}

	if len(meetings) == 0 {
		return
	}

	s.logger.Info("sending meeting reminders", "count", len(meetings))

	for _, m := range meetings {
		// Get participant emails and names
		type participantInfo struct {
			Email       string `db:"email"`
			DisplayName string `db:"display_name"`
		}
		var participants []participantInfo
		s.db.SelectContext(ctx, &participants,
			`SELECT u.email, u.display_name
			 FROM meeting_participants mp
			 JOIN users u ON mp.user_id = u.id
			 WHERE mp.meeting_id = $1 AND u.email != ''`, m.ID,
		)
		if len(participants) == 0 {
			continue
		}

		// Get workspace name
		var wsName string
		s.db.GetContext(ctx, &wsName, "SELECT name FROM workspaces WHERE id = $1", m.WorkspaceID)

		// Parse agenda items
		type agendaItem struct {
			Text string `json:"text"`
		}
		var agendaItems []agendaItem
		json.Unmarshal(m.AgendaItems, &agendaItems)

		names := make([]string, len(participants))
		emails := make([]string, len(participants))
		for i, p := range participants {
			names[i] = p.DisplayName
			emails[i] = p.Email
		}

		agendaTexts := make([]string, len(agendaItems))
		for i, a := range agendaItems {
			agendaTexts[i] = a.Text
		}

		html := email.RenderMeetingReminder(email.MeetingReminderData{
			WorkspaceName: wsName,
			MeetingTitle:  m.Title,
			MeetingMode:   m.Mode,
			ScheduledAt:   m.ScheduledAt.Local().Format("3:04 PM"),
			Participants:  names,
			AgendaItems:   agendaTexts,
		})

		subject := fmt.Sprintf("⏰ %s starts in 15 minutes", m.Title)
		if err := s.email.Send(emails, subject, html); err != nil {
			s.logger.Error("meeting reminder: send failed", "meeting", m.Title, "error", err)
		}
	}
}

func timeAgo(t time.Time) string {
	d := time.Since(t)
	switch {
	case d < time.Minute:
		return "just now"
	case d < time.Hour:
		m := int(d.Minutes())
		return fmt.Sprintf("%dm ago", m)
	case d < 24*time.Hour:
		h := int(d.Hours())
		return fmt.Sprintf("%dh ago", h)
	default:
		days := int(d.Hours() / 24)
		return fmt.Sprintf("%dd ago", days)
	}
}
