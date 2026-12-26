package services

import (
	"log/slog"
	"os"
	"runtime"
	"sync"

	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/config"
	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/sessions"
	"github.com/DaviMGDev/tomo/internal/theme"
	"github.com/DaviMGDev/tomo/internal/workspace"
)

// AppOptions configures AppService without coupling it to any transport.
type AppOptions struct {
	Version        string
	Commit         string
	BuildDate      string
	RuntimeMode    RuntimeMode
	Capabilities   Capabilities
	Dirs           platform.AppDirs
	PendingOpens   []workspace.OpenPlan
	Logger         *slog.Logger
	ThemeDetect    func() theme.SystemTheme
	ConfigService  *ConfigService
	SessionService *SessionService
}

// AppService exposes core application lifecycle, build info, and system theme detection.
type AppService struct {
	mu           sync.RWMutex
	opts         AppOptions
	ready        bool
	logger       *slog.Logger
	detectTheme  func() theme.SystemTheme
	pendingOpens []workspace.OpenPlan
}

// NewAppService creates a new transport-agnostic AppService.
func NewAppService(opts AppOptions) *AppService {
	logger := opts.Logger
	if logger == nil {
		logger = slog.Default()
	}
	detect := opts.ThemeDetect
	if detect == nil {
		detect = theme.DetectSystem
	}
	if opts.Version == "" {
		opts.Version = "dev"
	}
	if opts.Commit == "" {
		opts.Commit = "unknown"
	}
	if opts.BuildDate == "" {
		opts.BuildDate = "unknown"
	}
	if opts.RuntimeMode == "" {
		opts.RuntimeMode = RuntimeWeb
	}
	pending := cloneOpenPlans(opts.PendingOpens)

	return &AppService{
		opts:         opts,
		logger:       logger,
		detectTheme:  detect,
		pendingOpens: pending,
	}
}

func cloneOpenPlans(src []workspace.OpenPlan) []workspace.OpenPlan {
	out := make([]workspace.OpenPlan, len(src))
	for i, p := range src {
		groups := make([]workspace.OpenGroup, len(p.Groups))
		for j, g := range p.Groups {
			g.Files = append([]string{}, g.Files...)
			if g.Files == nil {
				g.Files = []string{}
			}
			groups[j] = g
		}
		ignored := append([]workspace.IgnoredEntry{}, p.Ignored...)
		if ignored == nil {
			ignored = []workspace.IgnoredEntry{}
		}
		warnings := append([]string{}, p.Warnings...)
		if warnings == nil {
			warnings = []string{}
		}
		out[i] = workspace.OpenPlan{
			Groups:   groups,
			Winner:   p.Winner,
			Ignored:  ignored,
			Warnings: warnings,
		}
	}
	return out
}

// Bootstrap returns the initial state required by the frontend at startup (SPEC §9.4).
func (s *AppService) Bootstrap() Result[BootstrapPayload] {
	sysTheme := s.detectTheme()
	build := s.buildInfo()

	cfg := config.Default()
	if s.opts.ConfigService != nil {
		if res := s.opts.ConfigService.GetConfig(); res.OK {
			cfg = res.Value
		}
	}
	sess := sessions.Default()
	if s.opts.SessionService != nil {
		if res := s.opts.SessionService.LoadSessions(); res.OK {
			sess = res.Value
		}
	}

	s.mu.RLock()
	pending := cloneOpenPlans(s.pendingOpens)
	s.mu.RUnlock()

	return OKResult(BootstrapPayload{
		Version:      build.Version,
		Runtime:      s.opts.RuntimeMode,
		Capabilities: s.opts.Capabilities,
		Config:       cfg,
		Sessions:     sess,
		SystemTheme:  sysTheme,
		Paths:        s.opts.Dirs,
		PendingOpens: pending,
		Build:        build,
	})
}

// Ready signals that the frontend has hydrated and is interactive.
func (s *AppService) Ready() Result[struct{}] {
	s.mu.Lock()
	first := !s.ready
	s.ready = true
	s.mu.Unlock()
	if first {
		s.logger.Info("frontend ready", "component", "app", "op", "ready", "runtime", s.opts.RuntimeMode)
	}
	return OKResult(struct{}{})
}

// IsReady reports whether the frontend has signaled readiness.
func (s *AppService) IsReady() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.ready
}

// GetSystemTheme detects the host color scheme, suggested style, and optional sanitized palette.
func (s *AppService) GetSystemTheme() Result[theme.SystemTheme] {
	return OKResult(s.detectTheme())
}

// GetBuildInfo returns version, build metadata, and runtime mode.
func (s *AppService) GetBuildInfo() Result[BuildInfo] {
	return OKResult(s.buildInfo())
}

// OpenAppDataFolder opens <appDataDir> in the OS file manager without invoking a shell.
func (s *AppService) OpenAppDataFolder() Result[struct{}] {
	if s.opts.Dirs.DataDir == "" {
		return ErrResult[struct{}](ErrIO, "Diretório de dados indisponível.")
	}
	if err := os.MkdirAll(s.opts.Dirs.DataDir, 0o700); err != nil {
		s.logger.Warn("failed to create app data folder", "component", "app", "err", err)
		return ErrResult[struct{}](ErrIO, "Não foi possível preparar a pasta de dados.")
	}
	if err := platform.OpenFolderInFileManager(s.opts.Dirs.DataDir); err != nil {
		s.logger.Warn("failed to open app data folder", "component", "app", "err", err)
		return ErrResult[struct{}](ErrIO, "Não foi possível abrir a pasta de dados.")
	}
	return OKResult(struct{}{})
}

// OpenLogsFolder opens <appDataDir>/logs in the OS file manager without invoking a shell.
func (s *AppService) OpenLogsFolder() Result[struct{}] {
	if s.opts.Dirs.LogsDir == "" {
		return ErrResult[struct{}](ErrIO, "Diretório de logs indisponível.")
	}
	if err := os.MkdirAll(s.opts.Dirs.LogsDir, 0o700); err != nil {
		s.logger.Warn("failed to create logs folder", "component", "app", "err", err)
		return ErrResult[struct{}](ErrIO, "Não foi possível preparar a pasta de logs.")
	}
	if err := platform.OpenFolderInFileManager(s.opts.Dirs.LogsDir); err != nil {
		s.logger.Warn("failed to open logs folder", "component", "app", "err", err)
		return ErrResult[struct{}](ErrIO, "Não foi possível abrir a pasta de logs.")
	}
	return OKResult(struct{}{})
}

// OpenExternal opens an allowlisted http/https/mailto URL in the system default browser.
func (s *AppService) OpenExternal(rawURL string) Result[struct{}] {
	if _, err := platform.ValidateExternalURL(rawURL); err != nil {
		return ErrResult[struct{}](ErrInvalidArgs, "URL externa não permitida.")
	}
	if err := platform.OpenBrowser(rawURL); err != nil {
		s.logger.Warn("failed to open external url", "component", "app", "err", err)
		return ErrResult[struct{}](ErrIO, "Não foi possível abrir o link externo.")
	}
	return OKResult(struct{}{})
}

func (s *AppService) buildInfo() BuildInfo {
	return BuildInfo{
		Name:        brand.Name,
		Version:     s.opts.Version,
		Commit:      s.opts.Commit,
		BuildDate:   s.opts.BuildDate,
		RuntimeMode: s.opts.RuntimeMode,
		Platform:    runtime.GOOS + "/" + runtime.GOARCH,
		License:     "Indefinida (D-02)",
	}
}
