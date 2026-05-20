package server

import (
	"log/slog"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/go-chi/httprate"
	"github.com/jmoiron/sqlx"
	"github.com/minio/minio-go/v7"
	"github.com/redis/go-redis/v9"

	"github.com/nexusos/backend/internal/auth"
	"github.com/nexusos/backend/internal/config"
	"github.com/nexusos/backend/internal/handler"
	appMiddleware "github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/ws"
)

type Deps struct {
	Config *config.Config
	DB     *sqlx.DB
	Redis  *redis.Client
	MinIO  *minio.Client
	Hub    *ws.Hub
	Logger *slog.Logger
}

type Server struct {
	deps Deps
	jwt  *auth.JWTService
	h    *handler.Handler
}

func New(deps Deps) *Server {
	jwt := auth.NewJWTService(deps.Config)
	return &Server{
		deps: deps,
		jwt:  jwt,
		h:    handler.New(deps.DB, deps.Redis, deps.MinIO, deps.Hub, jwt, deps.Config, deps.Logger),
	}
}

func (s *Server) Router() *chi.Mux {
	r := chi.NewRouter()

	r.Use(chimiddleware.RequestID)
	r.Use(chimiddleware.RealIP)
	r.Use(appMiddleware.Logger(s.deps.Logger))
	r.Use(chimiddleware.Recoverer)
	r.Use(chimiddleware.Compress(5))

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   s.deps.Config.AllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Workspace-ID"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Use(httprate.LimitByIP(100, 1*time.Minute))

	r.Get("/health", s.h.Health())

	r.Route("/api/v1", func(r chi.Router) {
		// ── Public auth ──
		r.Group(func(r chi.Router) {
			r.Get("/auth/check-username", s.h.CheckUsername())
			r.Post("/auth/register", s.h.Register())
			r.Post("/auth/login", s.h.Login())
			r.Post("/auth/refresh", s.h.RefreshToken())
			r.Post("/auth/forgot-password", s.h.ForgotPassword())
			r.Post("/auth/reset-password", s.h.ResetPassword())
			r.Get("/auth/google-calendar/callback", s.h.GoogleCalendarCallback())
		})

		// ── Protected routes ──
		r.Group(func(r chi.Router) {
			r.Use(appMiddleware.Auth(s.jwt))

			r.Post("/auth/logout", s.h.Logout())
			r.Get("/auth/me", s.h.Me())
			r.Put("/auth/me", s.h.UpdateProfile())
			r.Post("/auth/change-password", s.h.ChangePassword())

			r.Post("/invitations/{token}/accept", s.h.AcceptInvitation())

			r.Get("/ws", s.h.WebSocket())

			// ── Workspaces ──
			r.Route("/workspaces", func(r chi.Router) {
				r.Get("/", s.h.ListWorkspaces())
				r.Post("/", s.h.CreateWorkspace())

				r.Route("/{workspaceID}", func(r chi.Router) {
					r.Use(appMiddleware.WorkspaceMember(s.deps.DB))

					r.Get("/", s.h.GetWorkspace())
					r.Put("/", s.h.UpdateWorkspace())
					r.Delete("/", s.h.DeleteWorkspace())
					r.Get("/members", s.h.ListMembers())
					r.Post("/invite", s.h.InviteToWorkspace())
					r.Delete("/members/{userID}", s.h.RemoveMember())
					r.Put("/members/{userID}/role", s.h.UpdateMemberRole())

					// Pages
					r.Route("/pages", func(r chi.Router) {
						r.Get("/", s.h.ListPages())
						r.Post("/", s.h.CreatePage())
						r.Get("/tree", s.h.GetPageTree())
						r.Get("/trash", s.h.TrashPages())
						r.Delete("/trash", s.h.EmptyTrash())

						r.Route("/{pageID}", func(r chi.Router) {
							r.Get("/", s.h.GetPage())
							r.Put("/", s.h.UpdatePage())
							r.Delete("/", s.h.DeletePage())
							r.Delete("/permanent", s.h.PermanentDeletePage())
							r.Post("/restore", s.h.RestorePage())
							r.Post("/favorite", s.h.ToggleFavorite())
							r.Get("/versions", s.h.ListVersions())
							r.Post("/versions", s.h.CreateVersion())
							r.Post("/versions/{versionID}/restore", s.h.RestoreVersion())
						})
					})

					// Tasks
					r.Route("/tasks", func(r chi.Router) {
						r.Get("/", s.h.ListTasks())
						r.Post("/", s.h.CreateTask())

						r.Route("/{taskID}", func(r chi.Router) {
							r.Get("/", s.h.GetTask())
							r.Put("/", s.h.UpdateTask())
							r.Delete("/", s.h.DeleteTask())
							r.Get("/comments", s.h.ListTaskComments())
							r.Post("/comments", s.h.CreateTaskComment())
						})
					})

					// Files
					r.Route("/files", func(r chi.Router) {
						r.Get("/", s.h.ListFiles())
						r.Post("/upload", s.h.UploadFile())
						r.Delete("/{fileID}", s.h.DeleteFile())
					})

					// Search
					r.Get("/search", s.h.Search())

					// Notifications
					r.Route("/notifications", func(r chi.Router) {
						r.Get("/", s.h.ListNotifications())
						r.Post("/{notificationID}/read", s.h.MarkNotificationRead())
						r.Post("/read-all", s.h.MarkAllNotificationsRead())
					})

					// AI
					r.Route("/ai", func(r chi.Router) {
						r.Get("/models", s.h.ListAIModels())
						r.Route("/conversations", func(r chi.Router) {
							r.Get("/", s.h.ListConversations())
							r.Post("/", s.h.CreateConversation())

							r.Route("/{conversationID}", func(r chi.Router) {
								r.Get("/", s.h.GetConversation())
								r.Delete("/", s.h.DeleteConversation())
								r.Post("/messages", s.h.SendAIMessage())
								r.Get("/messages", s.h.ListAIMessages())
								r.Post("/files", s.h.UploadConversationFile())
								r.Get("/files", s.h.ListConversationFiles())
							})
						})
						r.Post("/summarize", s.h.SummarizePage())
						r.Post("/extract-tasks", s.h.ExtractTasks())
					})

					// Knowledge Graph
					r.Route("/graph", func(r chi.Router) {
						r.Get("/", s.h.GetGraph())
						r.Post("/sync", s.h.SyncGraph())
						r.Get("/nodes", s.h.ListGraphNodes())
						r.Post("/nodes", s.h.CreateGraphNode())
						r.Delete("/nodes/{nodeID}", s.h.DeleteGraphNode())
						r.Post("/edges", s.h.CreateGraphEdge())
						r.Delete("/edges/{edgeID}", s.h.DeleteGraphEdge())
						r.Get("/neighbors/{nodeID}", s.h.GetNeighbors())
					})

					// Workflows
					r.Route("/workflows", func(r chi.Router) {
						r.Get("/", s.h.ListWorkflows())
						r.Post("/", s.h.CreateWorkflow())

						r.Route("/{workflowID}", func(r chi.Router) {
							r.Get("/", s.h.GetWorkflow())
							r.Put("/", s.h.UpdateWorkflow())
							r.Delete("/", s.h.DeleteWorkflow())
							r.Post("/execute", s.h.ExecuteWorkflow())
							r.Get("/executions", s.h.ListWorkflowExecutions())

							r.Route("/executions/{executionID}", func(r chi.Router) {
								r.Get("/", s.h.GetExecution())
								r.Get("/logs", s.h.ListExecutionLogs())
							})
						})
					})

					// Decisions
					r.Route("/decisions", func(r chi.Router) {
						r.Get("/", s.h.ListDecisions())
						r.Post("/", s.h.CreateDecision())

						r.Route("/{decisionID}", func(r chi.Router) {
							r.Get("/", s.h.GetDecision())
							r.Put("/", s.h.UpdateDecision())
							r.Delete("/", s.h.DeleteDecision())
							r.Post("/links", s.h.CreateDecisionLink())
							r.Delete("/links/{linkID}", s.h.DeleteDecisionLink())
						})
					})

					// AI Agents
					r.Route("/agents", func(r chi.Router) {
						r.Get("/", s.h.ListAgents())
						r.Post("/", s.h.CreateAgent())

						r.Route("/{agentID}", func(r chi.Router) {
							r.Get("/", s.h.GetAgent())
							r.Put("/", s.h.UpdateAgent())
							r.Delete("/", s.h.DeleteAgent())
							r.Post("/run", s.h.RunAgent())
							r.Get("/suggestions", s.h.ListAgentSuggestions())
							r.Post("/suggestions/{suggestionID}/accept", s.h.AcceptSuggestion())
							r.Post("/suggestions/{suggestionID}/dismiss", s.h.DismissSuggestion())
						})
					})

					// Meetings
					r.Route("/meetings", func(r chi.Router) {
						r.Get("/", s.h.ListMeetings())
						r.Post("/", s.h.CreateMeeting())

						r.Route("/{meetingID}", func(r chi.Router) {
							r.Get("/", s.h.GetMeeting())
							r.Put("/", s.h.UpdateMeeting())
							r.Delete("/", s.h.DeleteMeeting())
							r.Post("/participants", s.h.AddMeetingParticipant())
							r.Delete("/participants/{userID}", s.h.RemoveMeetingParticipant())
							r.Post("/convert-action-item", s.h.ConvertActionItemToTask())
							r.Post("/toggle-action-item", s.h.ToggleActionItemComplete())
							r.Post("/recording", s.h.UploadRecording())
							r.Get("/transcript", s.h.GetTranscript())
						})
					})

					// Whiteboards
					r.Route("/whiteboards", func(r chi.Router) {
						r.Get("/", s.h.ListWhiteboards())
						r.Post("/", s.h.CreateWhiteboard())

						r.Route("/{whiteboardID}", func(r chi.Router) {
							r.Get("/", s.h.GetWhiteboard())
							r.Put("/", s.h.UpdateWhiteboard())
							r.Delete("/", s.h.DeleteWhiteboard())
						})
					})

					// Google Calendar
					r.Route("/google-calendar", func(r chi.Router) {
						r.Get("/auth-url", s.h.GoogleCalendarAuthURL())
						r.Get("/status", s.h.GoogleCalendarStatus())
						r.Post("/disconnect", s.h.GoogleCalendarDisconnect())
						r.Post("/sync-meeting", s.h.GoogleCalendarSyncMeeting())
						r.Post("/sync-task", s.h.GoogleCalendarSyncTask())
					})

					// Health & Activity
					r.Get("/health-dashboard", s.h.GetHealthDashboard())
					r.Get("/activity", s.h.ListActivity())
					r.Post("/activity/{eventID}/undo", s.h.UndoAction())
				})
			})
		})
	})

	return r
}
