package main

import (
	"context"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/DaviMGDev/tomo/frontend"
	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/cli"
	"github.com/DaviMGDev/tomo/internal/config"
	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/sessions"
	httptransport "github.com/DaviMGDev/tomo/internal/transport/http"
	"github.com/DaviMGDev/tomo/internal/workspace"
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

	dirs, err := platform.ResolveAppDirs()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Não foi possível resolver os diretórios de dados do %s: %v\n", brand.Name, err)
		return 1
	}

	debug := strings.EqualFold(strings.TrimSpace(os.Getenv("TOMO_LOG_LEVEL")), "debug")
	logger, logCloser, logErr := platform.NewAppLogger(dirs.LogsDir, debug)
	defer func() { _ = logCloser.Close() }()
	if logErr != nil {
		logger.Warn("file logging disabled; falling back to stderr", "component", "boot", "err", logErr)
	}

	cfgStore := config.NewStore(dirs.DataDir, logger)
	cfgStore.Load()
	sessStore := sessions.NewStore(dirs.DataDir, logger)
	sessStore.Load()

	bus := services.NewEventBus()
	cfgSvc := services.NewConfigService(cfgStore, logger)
	sessSvc := services.NewSessionService(sessStore, logger)
	workspaceSvc := services.NewWorkspaceService(cfgStore, bus, logger)
	defer workspaceSvc.Close()

	var pendingOpens []workspace.OpenPlan
	if len(cfg.Paths) > 0 {
		cwd, _ := os.Getwd()
		if plan := workspaceSvc.PlanOpen(cfg.Paths, cwd); plan.OK {
			pendingOpens = append(pendingOpens, plan.Value)
		}
	}

	appSvc := services.NewAppService(services.AppOptions{
		Version:        version,
		Commit:         commit,
		BuildDate:      buildDate,
		RuntimeMode:    services.RuntimeWeb,
		Capabilities:   services.Capabilities{},
		Dirs:           dirs,
		PendingOpens:   pendingOpens,
		Logger:         logger,
		ConfigService:  cfgSvc,
		SessionService: sessSvc,
	})

	var execDefaultDir string
	if exe, exeErr := os.Executable(); exeErr == nil {
		execDefaultDir = filepath.Join(filepath.Dir(exe), "frontend", "dist")
	}
	staticFS := resolveStaticFS(frontend.DistFS(), os.Getenv("TOMO_STATIC_DIR"), execDefaultDir, logger)
	srv, err := httptransport.NewServer(httptransport.Options{
		Host:             "127.0.0.1",
		Port:             cfg.Port,
		AppService:       appSvc,
		ConfigService:    cfgSvc,
		SessionService:   sessSvc,
		WorkspaceService: workspaceSvc,
		EventBus:         bus,
		StaticFS:         staticFS,
		Logger:           logger,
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

func resolveStaticFS(embedded fs.FS, envDir, defaultDir string, logger *slog.Logger) fs.FS {
	if embedded != nil {
		if info, err := fs.Stat(embedded, "index.html"); err == nil && !info.IsDir() {
			return embedded
		}
		if logger != nil {
			logger.Warn("embedded static FS is missing index.html", "component", "boot")
		}
	}
	if d := strings.TrimSpace(envDir); d != "" {
		if dirHasRegularIndex(d) {
			return os.DirFS(d)
		}
		if logger != nil {
			logger.Warn("TOMO_STATIC_DIR ignored: missing regular index.html", "component", "boot", "dir", d)
		}
	}
	if d := strings.TrimSpace(defaultDir); d != "" && dirHasRegularIndex(d) {
		return os.DirFS(d)
	}
	return nil
}

func dirHasRegularIndex(dir string) bool {
	info, err := os.Lstat(filepath.Join(dir, "index.html"))
	return err == nil && info.Mode().IsRegular()
}
