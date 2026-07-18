package email

import (
	"fmt"
	"html"
	"strings"
)

type ActivitySummary struct {
	EventType   string
	EntityType  string
	EntityLabel string
	TimeAgo     string
}

type WorkspaceBriefData struct {
	WorkspaceName  string
	Date           string
	TotalPages     int
	TotalTasks     int
	CompletedTasks int
	TotalMembers   int
	TotalWorkflows int
	ActiveWorkflows int
	StalePages     int
	OverdueTasks   int
	RecentActivity []ActivitySummary
	MeetingsToday  int
}

type TaskEmailItem struct {
	Title        string
	AssigneeName string
	Priority     string
	DueDate      string
	IsOverdue    bool
}

type IncompleteTasksData struct {
	WorkspaceName   string
	Date            string
	TodoTasks       []TaskEmailItem
	InProgressTasks []TaskEmailItem
	InReviewTasks   []TaskEmailItem
}

type MeetingReminderData struct {
	WorkspaceName string
	MeetingTitle  string
	MeetingMode   string
	ScheduledAt   string
	Participants  []string
	AgendaItems   []string
}

func RenderMeetingReminder(d MeetingReminderData) string {
	var sb strings.Builder
	sb.WriteString(emailHead("Meeting Starting Soon"))
	sb.WriteString(fmt.Sprintf(`<tr><td style="padding:30px 32px 20px">
		<div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#6b7080;margin-bottom:6px">%s</div>
		<h1 style="margin:0;font-size:22px;color:#f0f1f3">%s</h1>
		<p style="margin:6px 0 0;font-size:13px;color:#6b7080">Starts at <strong style="color:#f0f1f3">%s</strong> &middot; %s</p>
	</td></tr>`, html.EscapeString(d.WorkspaceName), html.EscapeString(d.MeetingTitle), html.EscapeString(d.ScheduledAt), html.EscapeString(d.MeetingMode)))

	sb.WriteString(`<tr><td style="padding:0 32px 20px">
		<table width="100%" cellpadding="0" cellspacing="0" style="background:#1a1d27;border-radius:8px;padding:16px">
		<tr><td style="padding:16px">
		<div style="font-size:13px;font-weight:600;color:#a78bfa;margin-bottom:10px">⏰ Starting in 15 minutes</div>`)

	if len(d.Participants) > 0 {
		escapedParticipants := make([]string, len(d.Participants))
		for i, p := range d.Participants {
			escapedParticipants[i] = html.EscapeString(p)
		}
		sb.WriteString(`<div style="font-size:12px;color:#6b7080;margin-bottom:6px">Participants:</div>`)
		sb.WriteString(`<div style="font-size:13px;color:#e2e4e9">`)
		sb.WriteString(strings.Join(escapedParticipants, ", "))
		sb.WriteString(`</div>`)
	}

	if len(d.AgendaItems) > 0 {
		sb.WriteString(`<div style="font-size:12px;color:#6b7080;margin-top:12px;margin-bottom:6px">Agenda:</div>`)
		for _, item := range d.AgendaItems {
			sb.WriteString(fmt.Sprintf(`<div style="font-size:13px;color:#e2e4e9;padding:2px 0">• %s</div>`, html.EscapeString(item)))
		}
	}

	sb.WriteString(`</td></tr></table></td></tr>`)
	sb.WriteString(emailFoot())
	return sb.String()
}

func RenderWorkspaceBrief(d WorkspaceBriefData) string {
	var sb strings.Builder

	taskPct := 0
	if d.TotalTasks > 0 {
		taskPct = d.CompletedTasks * 100 / d.TotalTasks
	}

	sb.WriteString(emailHead("Daily Workspace Brief"))
	sb.WriteString(`<tr><td style="padding:32px 36px 0">`)
	sb.WriteString(fmt.Sprintf(`<h1 style="margin:0 0 4px;font-size:22px;font-weight:700;color:#e8e8ec">%s</h1>`, html.EscapeString(d.WorkspaceName)))
	sb.WriteString(fmt.Sprintf(`<p style="margin:0;font-size:13px;color:#8b8b9e">Daily Brief &middot; %s</p>`, html.EscapeString(d.Date)))
	sb.WriteString(`</td></tr>`)

	// Stats grid
	sb.WriteString(`<tr><td style="padding:24px 36px 0">`)
	sb.WriteString(`<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`)
	sb.WriteString(statCard("Pages", fmt.Sprintf("%d", d.TotalPages), "#7c5cfc", ""))
	sb.WriteString(statCard("Tasks", fmt.Sprintf("%d", d.TotalTasks), "#e6a23c", fmt.Sprintf("%d%% done", taskPct)))
	sb.WriteString(statCard("Members", fmt.Sprintf("%d", d.TotalMembers), "#67c587", ""))
	sb.WriteString(statCard("Workflows", fmt.Sprintf("%d", d.TotalWorkflows), "#5bc0de", fmt.Sprintf("%d active", d.ActiveWorkflows)))
	sb.WriteString(`</tr></table>`)
	sb.WriteString(`</td></tr>`)

	// Health alerts
	if d.StalePages > 0 || d.OverdueTasks > 0 || d.MeetingsToday > 0 {
		sb.WriteString(`<tr><td style="padding:20px 36px 0">`)
		sb.WriteString(`<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#1e1e2e;border-radius:10px;border:1px solid #2a2a3c">`)
		sb.WriteString(`<tr><td style="padding:14px 18px">`)
		sb.WriteString(`<p style="margin:0 0 10px;font-size:12px;font-weight:600;color:#8b8b9e;text-transform:uppercase;letter-spacing:0.05em">Highlights</p>`)
		if d.OverdueTasks > 0 {
			sb.WriteString(alertRow("#e05252", fmt.Sprintf("%d overdue task%s", d.OverdueTasks, plural(d.OverdueTasks))))
		}
		if d.StalePages > 0 {
			sb.WriteString(alertRow("#e6a23c", fmt.Sprintf("%d stale page%s (not edited in 30+ days)", d.StalePages, plural(d.StalePages))))
		}
		if d.MeetingsToday > 0 {
			sb.WriteString(alertRow("#5bc0de", fmt.Sprintf("%d meeting%s scheduled today", d.MeetingsToday, plural(d.MeetingsToday))))
		}
		sb.WriteString(`</td></tr></table>`)
		sb.WriteString(`</td></tr>`)
	}

	// Recent activity
	if len(d.RecentActivity) > 0 {
		sb.WriteString(`<tr><td style="padding:20px 36px 0">`)
		sb.WriteString(`<p style="margin:0 0 12px;font-size:12px;font-weight:600;color:#8b8b9e;text-transform:uppercase;letter-spacing:0.05em">Recent Activity</p>`)
		sb.WriteString(`<table width="100%" cellpadding="0" cellspacing="0" border="0">`)
		for _, a := range d.RecentActivity {
			color := "#67c587"
			if a.EventType == "delete" {
				color = "#e05252"
			} else if a.EventType == "update" {
				color = "#5bc0de"
			}
			label := a.EntityLabel
			if label == "" {
				label = a.EntityType
			}
			sb.WriteString(fmt.Sprintf(`<tr><td style="padding:6px 0;font-size:13px;color:#c4c4d4"><span style="display:inline-block;width:8px;height:8px;border-radius:50%%;background:%s;margin-right:8px"></span>%s <span style="color:#8b8b9e">%s</span> <span style="color:#5a5a6e;font-size:11px">%s</span></td></tr>`, color, html.EscapeString(capitalize(a.EventType)), html.EscapeString(label), html.EscapeString(a.TimeAgo)))
		}
		sb.WriteString(`</table>`)
		sb.WriteString(`</td></tr>`)
	}

	sb.WriteString(emailFoot())
	return sb.String()
}

func RenderIncompleteTasks(d IncompleteTasksData) string {
	var sb strings.Builder
	total := len(d.TodoTasks) + len(d.InProgressTasks) + len(d.InReviewTasks)

	sb.WriteString(emailHead("Incomplete Tasks Report"))
	sb.WriteString(`<tr><td style="padding:32px 36px 0">`)
	sb.WriteString(fmt.Sprintf(`<h1 style="margin:0 0 4px;font-size:22px;font-weight:700;color:#e8e8ec">%s</h1>`, html.EscapeString(d.WorkspaceName)))
	sb.WriteString(fmt.Sprintf(`<p style="margin:0;font-size:13px;color:#8b8b9e">Task Report &middot; %s &middot; %d incomplete</p>`, html.EscapeString(d.Date), total))
	sb.WriteString(`</td></tr>`)

	if len(d.TodoTasks) > 0 {
		sb.WriteString(taskSection("To Do", "#e6a23c", d.TodoTasks))
	}
	if len(d.InProgressTasks) > 0 {
		sb.WriteString(taskSection("In Progress", "#5bc0de", d.InProgressTasks))
	}
	if len(d.InReviewTasks) > 0 {
		sb.WriteString(taskSection("In Review", "#7c5cfc", d.InReviewTasks))
	}

	if total == 0 {
		sb.WriteString(`<tr><td style="padding:32px 36px;text-align:center">`)
		sb.WriteString(`<p style="font-size:15px;color:#67c587;font-weight:600">All tasks are complete! 🎉</p>`)
		sb.WriteString(`</td></tr>`)
	}

	sb.WriteString(emailFoot())
	return sb.String()
}

func emailHead(title string) string {
	escapedTitle := html.EscapeString(title)
	return fmt.Sprintf(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title></head>
<body style="margin:0;padding:0;background:#121218;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table width="100%%" cellpadding="0" cellspacing="0" border="0" style="background:#121218"><tr><td align="center" style="padding:24px 16px">
<table width="600" cellpadding="0" cellspacing="0" border="0" style="background:#16161e;border-radius:14px;border:1px solid #2a2a3c;overflow:hidden">
<tr><td style="padding:20px 36px;background:linear-gradient(135deg,#1a1a2e 0%%,#16161e 100%%);border-bottom:1px solid #2a2a3c">
<table width="100%%" cellpadding="0" cellspacing="0" border="0"><tr>
<td><span style="font-size:16px;font-weight:700;color:#7c5cfc">◆ NexusOS</span></td>
<td align="right"><span style="font-size:11px;color:#5a5a6e">%s</span></td>
</tr></table>
</td></tr>`, escapedTitle, escapedTitle)
}

func emailFoot() string {
	return `<tr><td style="padding:20px 36px;border-top:1px solid #2a2a3c">
<p style="margin:0;font-size:11px;color:#5a5a6e;text-align:center">Sent by NexusOS &middot; Manage notifications in workspace settings</p>
</td></tr></table></td></tr></table></body></html>`
}

func statCard(label, value, color, sub string) string {
	subHTML := ""
	if sub != "" {
		subHTML = fmt.Sprintf(`<p style="margin:2px 0 0;font-size:11px;color:#8b8b9e">%s</p>`, html.EscapeString(sub))
	}
	return fmt.Sprintf(`<td width="25%%" style="padding:0 4px"><table width="100%%" cellpadding="0" cellspacing="0" border="0" style="background:#1e1e2e;border-radius:10px;border:1px solid #2a2a3c"><tr><td style="padding:14px 16px">
<p style="margin:0;font-size:11px;font-weight:600;color:#8b8b9e;text-transform:uppercase;letter-spacing:0.04em">%s</p>
<p style="margin:4px 0 0;font-size:24px;font-weight:700;color:%s">%s</p>%s
</td></tr></table></td>`, html.EscapeString(label), color, html.EscapeString(value), subHTML)
}

func alertRow(color, text string) string {
	return fmt.Sprintf(`<p style="margin:0 0 6px;font-size:13px;color:#c4c4d4"><span style="display:inline-block;width:8px;height:8px;border-radius:50%%;background:%s;margin-right:8px"></span>%s</p>`, color, html.EscapeString(text))
}

func taskSection(title, color string, tasks []TaskEmailItem) string {
	var sb strings.Builder
	sb.WriteString(`<tr><td style="padding:20px 36px 0">`)
	sb.WriteString(fmt.Sprintf(`<p style="margin:0 0 10px;font-size:12px;font-weight:600;color:%s;text-transform:uppercase;letter-spacing:0.05em">%s (%d)</p>`, color, html.EscapeString(title), len(tasks)))
	sb.WriteString(`<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#1e1e2e;border-radius:10px;border:1px solid #2a2a3c">`)
	for i, t := range tasks {
		borderTop := ""
		if i > 0 {
			borderTop = "border-top:1px solid #2a2a3c;"
		}
		dueDateHTML := ""
		if t.DueDate != "" {
			dueDateColor := "#8b8b9e"
			if t.IsOverdue {
				dueDateColor = "#e05252"
			}
			dueDateHTML = fmt.Sprintf(`<span style="font-size:11px;color:%s">Due: %s</span>`, dueDateColor, html.EscapeString(t.DueDate))
		}
		priorityHTML := priorityBadge(t.Priority)
		assigneeHTML := ""
		if t.AssigneeName != "" {
			assigneeHTML = fmt.Sprintf(`<span style="font-size:11px;color:#8b8b9e">→ %s</span>`, html.EscapeString(t.AssigneeName))
		}
		sb.WriteString(fmt.Sprintf(`<tr><td style="padding:10px 16px;%s">
<p style="margin:0;font-size:13px;font-weight:500;color:#e8e8ec">%s %s</p>
<p style="margin:4px 0 0;font-size:11px;color:#8b8b9e">%s %s</p>
</td></tr>`, borderTop, html.EscapeString(t.Title), priorityHTML, assigneeHTML, dueDateHTML))
	}
	sb.WriteString(`</table>`)
	sb.WriteString(`</td></tr>`)
	return sb.String()
}

func priorityBadge(p string) string {
	colors := map[string]string{
		"critical": "#e05252",
		"high":     "#e6a23c",
		"medium":   "#5bc0de",
		"low":      "#67c587",
	}
	c, ok := colors[p]
	if !ok {
		return ""
	}
	return fmt.Sprintf(`<span style="display:inline-block;font-size:10px;font-weight:600;color:%s;background:%s22;padding:1px 6px;border-radius:4px;margin-left:6px;text-transform:uppercase">%s</span>`, c, c, p)
}

func plural(n int) string {
	if n == 1 {
		return ""
	}
	return "s"
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
