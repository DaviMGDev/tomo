package services

import (
	"log/slog"
	"runtime"
	"sync"

	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/theme"
)

// AppOptions configures AppService without coupling it to any transport.
type AppOptions struct {
	Version      string
	Commit       string
	BuildDate    string
	RuntimeMode  RuntimeMode
	Capabilities Capabilities
	Dirs         platform.AppDirs
	PendingOpens []string
	Logger       *slog.Logger
	ThemeDetect  func() theme.SystemTheme
}

// AppService exposes core application lifecycle, build info, and system theme detection.
type AppService struct {
	mu           sync.RWMutex
	opts         AppOptions
	ready        bool
	logger       *slog.Logger
	detectTheme  func() theme.SystemTheme
	pendingOpens []string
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
	pending := make([]string, len(opts.PendingOpens))
	copy(pending, opts.PendingOpens)

	return &AppService{
		opts:         opts,
		logger:       logger,
		detectTheme:  detect,
		pendingOpens: pending,
	}
}

// Bootstrap returns the initial state required by the frontend at startup (SPEC §9.4).
func (s *AppService) Bootstrap() Result[BootstrapPayload] {
	sysTheme := s.detectTheme()
	build := s.buildInfo()

	s.mu.RLock()
	pending := make([]string, len(s.pendingOpens))
	copy(pending, s.pendingOpens)
	s.mu.RUnlock()

	return OKResult(BootstrapPayload{
		Version:      build.Version,
		Runtime:      s.opts.RuntimeMode,
		Capabilities: s.opts.Capabilities,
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
