package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/cli"
	"github.com/DaviMGDev/tomo/internal/platform"
	httptransport "github.com/DaviMGDev/tomo/internal/transport/http"
	"github.com/DaviMGDev/tomo/services"
)

var (
	version   = "0.1.0-dev"
	commit    = "dev"
	buildDate = "unknown"
)

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	cfg, err := cli.ParseServerArgs(args)
	if err != nil {
		fmt.Fprintf(os.Stderr, "%s\n%s", err.Error(), cli.ServerShortUsage())
		return 2
	}
	if cfg.ShowHelp {
		fmt.Print(cli.ServerHelpText())
		return 0
	}
	if cfg.ShowVersion {
		fmt.Println(cli.FormatVersion(brand.ServerBinary, version, commit, buildDate))
		return 0
	}

	logger := newLogger()
	dirs, err := platform.ResolveAppDirs()
	if err != nil {
		logger.Error("failed to resolve app directories", "component", "boot", "err", err)
		fmt.Fprintf(os.Stderr, "Não foi possível resolver os diretórios de dados do %s: %v\n", brand.Name, err)
		return 1
	}

	bus := services.NewEventBus()
	appSvc := services.NewAppService(services.AppOptions{
		Version:      version,
		Commit:       commit,
		BuildDate:    buildDate,
		RuntimeMode:  services.RuntimeWeb,
		Capabilities: services.Capabilities{},
		Dirs:         dirs,
		PendingOpens: cfg.Paths,
		Logger:       logger,
	})

	srv, err := httptransport.NewServer(httptransport.Options{
		Host:       "127.0.0.1",
		Port:       cfg.Port,
		AppService: appSvc,
		EventBus:   bus,
		Logger:     logger,
	})
	if err != nil {
		logger.Error("failed to initialize local server", "component", "boot", "err", err)
		fmt.Fprintf(os.Stderr, "Não foi possível inicializar o servidor local: %v\n", err)
		return 1
	}

	if err := srv.Start(); err != nil {
		logger.Error("failed to start local server", "component", "boot", "err", err)
		fmt.Fprintf(os.Stderr, "Não foi possível iniciar o servidor local: %v\n", err)
		return 1
	}

	authURL := srv.AuthURL()
	fmt.Printf("%s em execução em: %s\n", brand.ServerBinary, authURL)
	if !cfg.NoOpen {
		if err := platform.OpenBrowser(authURL); err != nil {
			logger.Warn("failed to open browser automatically", "component", "boot", "err", err)
			fmt.Fprintf(os.Stderr, "Aviso: abra manualmente no navegador: %s\n", authURL)
		}
	}

	sigCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-sigCtx.Done()

	logger.Info("shutting down local server", "component", "boot")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "component", "boot", "err", err)
		return 1
	}
	return 0
}

func newLogger() *slog.Logger {
	level := slog.LevelInfo
	if strings.EqualFold(strings.TrimSpace(os.Getenv("TOMO_LOG_LEVEL")), "debug") {
		level = slog.LevelDebug
	}
	return slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: level}))
}
