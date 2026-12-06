package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/config"
	"github.com/DeviFox/carfolio/server/internal/db"
	"github.com/DeviFox/carfolio/server/internal/feedback"
	"github.com/DeviFox/carfolio/server/internal/garage"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/DeviFox/carfolio/server/internal/mailer"
	"github.com/DeviFox/carfolio/server/internal/notifications"
	"github.com/DeviFox/carfolio/server/internal/recognize"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(log); err != nil {
		log.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	pushSender, err := notifications.NewSender(cfg.WebPushPublicKey, cfg.WebPushPrivateKey, cfg.WebPushSubject)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool, log); err != nil {
		return err
	}

	var mail mailer.Mailer = mailer.Log{Logger: log}
	if cfg.SMTPHost != "" {
		mail = mailer.SMTP{
			Host:     cfg.SMTPHost,
			Port:     cfg.SMTPPort,
			Username: cfg.SMTPUser,
			Password: cfg.SMTPPass,
			From:     cfg.SMTPFrom,
			FromName: "carvisio",
		}
		log.Info("mailer: smtp", "host", cfg.SMTPHost, "port", cfg.SMTPPort, "from", cfg.SMTPFrom)
	} else {
		log.Info("mailer: log only (SMTP_HOST is empty)")
	}

	authHandler, err := auth.NewHandler(auth.NewStore(pool), mail, log, auth.Options{
		SecureCookie:       cfg.CookieSecure,
		TrustProxy:         cfg.TrustProxy,
		AppURL:             cfg.AppURL,
		GoogleClientID:     cfg.GoogleClientID,
		GoogleClientSecret: cfg.GoogleClientSecret,
		GoogleRedirectURI:  cfg.GoogleRedirectURI,
	})
	if err != nil {
		return err
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(ctx); err != nil {
			http.Error(w, "db unavailable", http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte("ok"))
	})
	authHandler.Routes(mux)
	garage.NewHandler(garage.NewStore(pool), log, cfg.TrustProxy).Routes(mux, authHandler.RequireUser)
	notifications.NewHandler(pool, pushSender, log).Routes(mux, authHandler.RequireUser)
	recognize.NewHandler(recognize.Config{
		APIKey:          cfg.OpenRouterAPIKey,
		Model:           cfg.OpenRouterModel,
		ReasoningEffort: cfg.OpenRouterEffort,
	}, log).Routes(mux, authHandler.RequireUser)
	feedback.NewHandler(feedback.NewStore(pool), mail, log, feedback.Options{
		To:         cfg.FeedbackTo,
		TrustProxy: cfg.TrustProxy,
	}).Routes(mux, authHandler.OptionalUser)

	if pushSender != nil {
		worker := notifications.NewWorker(pool, pushSender.Send, log)
		workerDone := make(chan struct{})
		go func() {
			defer close(workerDone)
			worker.Run(ctx)
		}()
		defer func() {
			stop()
			<-workerDone
		}()
	}

	srv := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           httpx.CORS(cfg.AllowedOrigins, httpx.CheckOrigin(cfg.AllowedOrigins, mux)),
		ReadHeaderTimeout: 5 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.HTTPAddr)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		log.Info("shutting down")
	}

	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelShutdown()
	return srv.Shutdown(shutdownCtx)
}
