package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"

	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"

	"shiba/internal/config"
	"shiba/internal/database"
	"shiba/internal/handler"
	"shiba/internal/livekit"
	"shiba/internal/middleware"
	"shiba/internal/nats"
	"shiba/internal/push"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/ws"
	"shiba/migrations"
)

func main() {

	logger := log.New(os.Stdout, "[shiba] ", log.LstdFlags)

	cfg, err := config.Load()
	if err != nil {
		logger.Fatalf("failed to load config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())

	db, err := database.New(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Fatalf("failed to connect to database: %v", err)
	}
	defer db.Close()
	logger.Println("connected to database")
	if err := migrations.EnsureDirectGuests(ctx, db.Pool); err != nil {
		logger.Fatalf("direct guest migration failed: %v", err)
	}
	if err := migrations.EnsureCallAdmissions(ctx, db.Pool); err != nil {
		logger.Fatalf("call admission migration failed: %v", err)
	}
	sender, err := push.New(db.Pool, os.Getenv("VAPID_PRIVATE_KEY"), os.Getenv("VAPID_CONTACT"))
	if err != nil {
		logger.Fatal(err)
	}
	go sender.Run(ctx, logger)
	defer cancel()

	if cfg.Env == "production" && !strings.HasPrefix(cfg.NatsURL, "tls://") {
		logger.Fatal("production requires TLS for NATS")
	}
	natsClient, err := nats.NewClient(cfg.NatsURL, logger)
	if err != nil {
		logger.Fatalf("failed to connect to NATS: %v", err)
	}
	defer natsClient.Close()
	publisher := nats.NewPublisher(natsClient, logger)
	livekitClient := livekit.NewClient(cfg.LiveKitURL, cfg.LiveKitAPIKey, cfg.LiveKitAPISecret)

	userRepo := repository.NewUserRepository(db.Pool)
	friendshipRepo := repository.NewFriendshipRepository(db.Pool)
	chatroomRepo := repository.NewChatroomRepository(db.Pool)
	messageRepo := repository.NewMessageRepository(db.Pool)
	callRepo := repository.NewCallRepository(db.Pool)

	authService := service.NewAuthService(
		userRepo,
		cfg.GoogleClientID,
		cfg.GoogleClientSecret,
		cfg.GoogleRedirectURL,
		cfg.JWTSecret,
		cfg.JWTExpiryHours,
		cfg.JWTRefreshExpiryDays,
	)
	userService := service.NewUserService(userRepo)
	friendshipService := service.NewFriendshipService(friendshipRepo, userRepo)
	chatroomService := service.NewChatroomService(chatroomRepo, callRepo, livekitClient)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)

	kubeConfig, err := rest.InClusterConfig()
	if err != nil {
		logger.Fatal(err)
	}
	kubeClient, err := kubernetes.NewForConfig(kubeConfig)
	if err != nil {
		logger.Fatal(err)
	}
	containerService := service.NewContainerService(callRepo, chatroomRepo, livekitClient, kubeClient, cfg.BrowserImage)
	chatroomRepo.StopRoomBrowser = containerService.StopBrowserInternal
	chatroomRepo.BeforeOwnerChange = containerService.BeforeOwnerChange
	callService := service.NewCallService(callRepo, chatroomRepo, userRepo, livekitClient, containerService)

	go callService.RunDirectCleanup(ctx, logger)
	go containerService.RunBrowserCleanup(ctx, logger)
	hub := ws.NewHub(natsClient, publisher, chatroomRepo, logger)
	go hub.Run()

	authHandler := handler.NewAuthHandler(authService)
	userHandler := handler.NewUserHandler(userService)
	friendshipHandler := handler.NewFriendshipHandler(friendshipService)
	directMessages := handler.DirectMessages(repository.NewDirectMessageRepository(db.Pool))
	chatroomHandler := handler.NewChatroomHandler(chatroomService, publisher)
	messageHandler := handler.NewMessageHandler(messageService, publisher)
	callHandler := handler.NewCallHandler(callService, containerService, publisher)
	wsHandler := handler.NewWSHandler(hub, logger)

	authMiddleware := middleware.NewAuthMiddleware(cfg.JWTSecret)

	r := chi.NewRouter()

	r.Use(chimiddleware.RequestID)
	r.Use(chimiddleware.RealIP)
	r.Use(middleware.Logging(logger))
	r.Use(chimiddleware.Recoverer)
	r.Use(middleware.CORS([]string{"*"})) // TODO: restrict in production

	r.Post("/webhooks/livekit", handler.LiveKitEvents(cfg.LiveKitAPIKey, cfg.LiveKitAPISecret, publisher.PublishScreeningChanged, livekitClient.SyncBrowserOwner))

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		if !natsClient.IsConnected() {
			http.Error(w, "message service unavailable", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("ok"))
	})

	r.Route("/auth", func(r chi.Router) {
		r.Get("/google", authHandler.GoogleLogin)
		r.Get("/google/callback", authHandler.GoogleCallback)
		r.Post("/refresh", authHandler.RefreshToken)
		r.Post("/logout", authHandler.Logout)
	})

	r.Route("/api", func(r chi.Router) {
		r.Use(authMiddleware.Authenticate)

		lounge := handler.Lounge{Pool: db.Pool}
		r.Get("/lounge-icons", lounge.Icons)
		r.Patch("/lounge-icons", lounge.Icons)
		r.Post("/attachments", lounge.Images)
		r.Get("/attachments", lounge.Images)

		direct := handler.DirectSessions(chatroomRepo)
		r.Get("/direct-sessions", direct)
		r.Post("/direct-sessions", direct)
		notifications := handler.Notifications(repository.Notifications{Pool: db.Pool})
		r.Get("/notifications", notifications)
		r.Post("/notifications", notifications)
		pushSettings := handler.Push(db.Pool, sender.PublicKey())
		r.Get("/notifications/push", pushSettings)
		r.Post("/notifications/push", pushSettings)
		r.Delete("/notifications/push", pushSettings)

		r.Route("/users", func(r chi.Router) {
			r.Get("/me", userHandler.GetMe)
			r.Patch("/me", userHandler.UpdateMe)
			r.Get("/me/browser/status", callHandler.UserBrowserStatus)
			r.Delete("/me/browser/profile", callHandler.DeleteUserData(false))
			r.Delete("/me", callHandler.DeleteUserData(true))
			r.Get("/search", userHandler.Search)
			r.Get("/{id}", userHandler.GetByID)
		})

		r.Route("/friends", func(r chi.Router) {
			r.Get("/", friendshipHandler.ListFriends)
			r.Post("/request", friendshipHandler.SendRequest)
			r.Get("/requests", friendshipHandler.ListPendingRequests)
			r.Post("/requests/{id}/accept", friendshipHandler.AcceptRequest)
			r.Post("/requests/{id}/reject", friendshipHandler.RejectRequest)
			r.Post("/requests/{id}/withdraw", friendshipHandler.WithdrawRequest)
			r.Delete("/{id}", friendshipHandler.RemoveFriend)
			r.Get("/{id}/messages", directMessages)
			r.Post("/{id}/messages", directMessages)
		})

		r.Route("/chatrooms", func(r chi.Router) {
			r.Get("/", chatroomHandler.List)
			r.Get("/invitations", chatroomHandler.Invitations)
			r.Post("/", chatroomHandler.Create)
			r.Post("/join/{code}", chatroomHandler.Join)
			r.Route("/{id}", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(handler.GroupOnly(chatroomRepo))
					r.Get("/", chatroomHandler.Get)
					r.Patch("/", chatroomHandler.Update)
					r.Delete("/", chatroomHandler.Delete)
					r.Post("/leave", chatroomHandler.LeaveWithReconciliation)

					r.Get("/invite", chatroomHandler.GetInvite)
					r.Post("/regenerate-invite", chatroomHandler.RegenerateInvite)

					r.Route("/members", func(r chi.Router) {
						r.Get("/", chatroomHandler.ListMembers)
						r.Post("/", chatroomHandler.AddFriends)
						r.Patch("/{uid}", chatroomHandler.UpdateMemberRole)
						r.Delete("/{uid}", chatroomHandler.KickMember)
						r.Post("/{uid}/ban", chatroomHandler.BanMember)
					})

					r.Route("/messages", func(r chi.Router) {
						r.Get("/", messageHandler.GetMessages)
						r.Post("/", messageHandler.SendMessage)
					})
				})
				r.Route("/call", func(r chi.Router) {
					r.Get("/", callHandler.GetActiveCall)
					r.Post("/start", callHandler.StartCall)
					r.Post("/join", callHandler.JoinCall)
					r.Post("/leave", callHandler.LeaveCall)
					r.Post("/end", callHandler.EndCall)
				})
			})
		})

		r.Route("/messages/{id}", func(r chi.Router) {
			r.Patch("/", messageHandler.EditMessage)
			r.Delete("/", messageHandler.DeleteMessage)
			r.Post("/read", messageHandler.MarkAsRead)
			r.Get("/receipts", messageHandler.GetReadReceipts)
		})

		r.Route("/calls/{id}", func(r chi.Router) {
			r.Post("/presence", callHandler.ScreeningChanged)
			r.Post("/mute/{uid}", callHandler.MuteParticipant)
			r.Post("/kick/{uid}", callHandler.KickFromCall)
			r.Route("/browser", func(r chi.Router) {
				r.Post("/start", callHandler.StartBrowser)
				r.Post("/stop", callHandler.StopBrowser)
				r.Get("/status", callHandler.GetBrowserStatus)
			})
		})
	})

	r.Group(func(r chi.Router) {
		r.Use(authMiddleware.Authenticate)
		r.Get("/ws", wsHandler.ServeWS)
	})

	server := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      r,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	go func() {
		sigs := make(chan os.Signal, 1)
		signal.Notify(sigs, syscall.SIGINT, syscall.SIGTERM)
		<-sigs

		logger.Println("shutting down server...")

		hub.Stop()

		shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer shutdownCancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Printf("server shutdown error: %v", err)
		}
	}()

	logger.Printf("server starting on port %s", cfg.Port)
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		logger.Fatalf("server error: %v", err)
	}

	logger.Println("server stopped")
}
