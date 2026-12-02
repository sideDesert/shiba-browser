package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	dockerclient "github.com/docker/go-sdk/client"
	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"

	"shiba/internal/config"
	"shiba/internal/database"
	"shiba/internal/handler"
	"shiba/internal/livekit"
	"shiba/internal/middleware"
	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/ws"
)

func main() {

	logger := log.New(os.Stdout, "[shiba] ", log.LstdFlags)

	cfg, err := config.Load()
	if err != nil {
		logger.Fatalf("failed to load config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	db, err := database.New(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Fatalf("failed to connect to database: %v", err)
	}
	defer db.Close()
	logger.Println("connected to database")

	// Connect to NATS
	natsClient, err := nats.NewClient(cfg.NatsURL, logger)
	if err != nil {
		logger.Fatalf("failed to connect to NATS: %v", err)
	}
	defer natsClient.Close()

	// NATS publisher
	publisher := nats.NewPublisher(natsClient, logger)

	// Docker client
	dockerClient, err := dockerclient.New(ctx)
	if err != nil {
		logger.Printf("warning: failed to create docker client (browser containers will not work): %v", err)
	}

	// LiveKit client
	livekitClient := livekit.NewClient(cfg.LiveKitURL, cfg.LiveKitAPIKey, cfg.LiveKitAPISecret)

	// Repositories
	userRepo := repository.NewUserRepository(db.Pool)
	friendshipRepo := repository.NewFriendshipRepository(db.Pool)
	chatroomRepo := repository.NewChatroomRepository(db.Pool)
	messageRepo := repository.NewMessageRepository(db.Pool)
	callRepo := repository.NewCallRepository(db.Pool)

	// Services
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
	chatroomService := service.NewChatroomService(chatroomRepo, callRepo)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	callService := service.NewCallService(callRepo, chatroomRepo, userRepo, livekitClient)
	containerService := service.NewContainerService(callRepo, chatroomRepo, livekitClient, dockerClient, cfg.BrowserImage)

	// WebSocket hub
	hub := ws.NewHub(natsClient, publisher, chatroomRepo, logger)
	go hub.Run()

	// Handlers
	authHandler := handler.NewAuthHandler(authService)
	userHandler := handler.NewUserHandler(userService)
	friendshipHandler := handler.NewFriendshipHandler(friendshipService)
	chatroomHandler := handler.NewChatroomHandler(chatroomService, publisher)
	messageHandler := handler.NewMessageHandler(messageService, publisher)
	callHandler := handler.NewCallHandler(callService, containerService, publisher)
	wsHandler := handler.NewWSHandler(hub, logger)

	// Middleware
	authMiddleware := middleware.NewAuthMiddleware(cfg.JWTSecret)

	r := chi.NewRouter()

	// Global middleware
	r.Use(chimiddleware.RequestID)
	r.Use(chimiddleware.RealIP)
	r.Use(middleware.Logging(logger))
	r.Use(chimiddleware.Recoverer)
	r.Use(middleware.CORS([]string{"*"})) // TODO: restrict in production

	// Health check
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("ok"))
	})

	// Auth routes (public)
	r.Route("/auth", func(r chi.Router) {
		r.Get("/google", authHandler.GoogleLogin)
		r.Get("/google/callback", authHandler.GoogleCallback)
		r.Post("/refresh", authHandler.RefreshToken)
		r.Post("/logout", authHandler.Logout)
	})

	// Protected API routes
	r.Route("/api", func(r chi.Router) {
		r.Use(authMiddleware.Authenticate)

		// Users
		r.Route("/users", func(r chi.Router) {
			r.Get("/me", userHandler.GetMe)
			r.Patch("/me", userHandler.UpdateMe)
			r.Get("/search", userHandler.Search)
			r.Get("/{id}", userHandler.GetByID)
		})

		// Friends
		r.Route("/friends", func(r chi.Router) {
			r.Get("/", friendshipHandler.ListFriends)
			r.Post("/request", friendshipHandler.SendRequest)
			r.Get("/requests", friendshipHandler.ListPendingRequests)
			r.Post("/requests/{id}/accept", friendshipHandler.AcceptRequest)
			r.Post("/requests/{id}/reject", friendshipHandler.RejectRequest)
			r.Delete("/{id}", friendshipHandler.RemoveFriend)
		})

		// Chatrooms
		r.Route("/chatrooms", func(r chi.Router) {
			r.Get("/", chatroomHandler.List)
			r.Post("/", chatroomHandler.Create)
			r.Post("/join/{code}", chatroomHandler.Join)
			r.Route("/{id}", func(r chi.Router) {
				r.Get("/", chatroomHandler.Get)
				r.Patch("/", chatroomHandler.Update)
				r.Delete("/", chatroomHandler.Delete)
				r.Post("/leave", chatroomHandler.LeaveWithReconciliation)
				r.Post("/regenerate-invite", chatroomHandler.RegenerateInvite)
				r.Post("/transfer-master", chatroomHandler.TransferMaster)

				// Members
				r.Route("/members", func(r chi.Router) {
					r.Get("/", chatroomHandler.ListMembers)
					r.Patch("/{uid}", chatroomHandler.UpdateMemberRole)
					r.Delete("/{uid}", chatroomHandler.KickMember)
					r.Post("/{uid}/ban", chatroomHandler.BanMember)
				})

				// Messages
				r.Route("/messages", func(r chi.Router) {
					r.Get("/", messageHandler.GetMessages)
					r.Post("/", messageHandler.SendMessage)
				})

				// Calls
				r.Route("/call", func(r chi.Router) {
					r.Get("/", callHandler.GetActiveCall)
					r.Post("/start", callHandler.StartCall)
					r.Post("/join", callHandler.JoinCall)
					r.Post("/leave", callHandler.LeaveCall)
					r.Post("/end", callHandler.EndCall)
				})
			})
		})

		// Messages (for edit/delete by message id)
		r.Route("/messages/{id}", func(r chi.Router) {
			r.Patch("/", messageHandler.EditMessage)
			r.Delete("/", messageHandler.DeleteMessage)
			r.Post("/read", messageHandler.MarkAsRead)
			r.Get("/receipts", messageHandler.GetReadReceipts)
		})

		// Calls (for mute/kick/browser by call id)
		r.Route("/calls/{id}", func(r chi.Router) {
			r.Post("/mute/{uid}", callHandler.MuteParticipant)
			r.Post("/kick/{uid}", callHandler.KickFromCall)
			r.Route("/browser", func(r chi.Router) {
				r.Post("/start", callHandler.StartBrowser)
				r.Post("/stop", callHandler.StopBrowser)
				r.Get("/status", callHandler.GetBrowserStatus)
			})
		})
	})

	// WebSocket endpoint (requires auth)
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

	// Graceful shutdown
	go func() {
		sigs := make(chan os.Signal, 1)
		signal.Notify(sigs, syscall.SIGINT, syscall.SIGTERM)
		<-sigs

		logger.Println("shutting down server...")

		// Stop WebSocket hub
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
