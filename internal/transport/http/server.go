// Package httptransport exposes Tomo's pure Go services over authenticated loopback HTTP/SSE (Stage 1).
package httptransport

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/security"
	"github.com/DaviMGDev/tomo/services"
)

// Options configures the local loopback HTTP/SSE server.
type Options struct {
	Host           string // must be empty or "127.0.0.1"
	Port           int    // 0 picks an ephemeral free port
	AppService       *services.AppService
	ConfigService    *services.ConfigService
	SessionService   *services.SessionService
	WorkspaceService *services.WorkspaceService
	EventBus         *services.EventBus
	RootProvider     security.ActiveRootProvider
	StaticFS         fs.FS
	Logger           *slog.Logger
}

// Server serves Tomo's RPC, SSE, asset handler, and optional embedded frontend strictly on 127.0.0.1.
type Server struct {
	opts         Options
	app          *services.AppService
	config       *services.ConfigService
	sessions     *services.SessionService
	workspace    *services.WorkspaceService
	bus          *services.EventBus
	assetHandler http.Handler
	logger       *slog.Logger
	sessionToken string
	csrfToken    string

	httpServer *http.Server
	listener   net.Listener
	port       int
	done       chan struct{}
	closeOnce  sync.Once
}

// NewServer validates options and constructs a Server with fresh 256-bit ephemeral tokens.
func NewServer(opts Options) (*Server, error) {
	if opts.Host != "" && opts.Host != "127.0.0.1" {
		return nil, fmt.Errorf("invalid bind host %q: tomo-server must bind strictly to 127.0.0.1", opts.Host)
	}
	if opts.Port < 0 || opts.Port > 65535 {
		return nil, fmt.Errorf("invalid port %d", opts.Port)
	}
	if opts.AppService == nil {
		return nil, errors.New("AppService is required")
	}
	if opts.EventBus == nil {
		opts.EventBus = services.NewEventBus()
	}
	if opts.RootProvider == nil && opts.WorkspaceService != nil {
		opts.RootProvider = opts.WorkspaceService
	}
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}

	sessionToken, err := generateToken256()
	if err != nil {
		return nil, fmt.Errorf("generate session token: %w", err)
	}
	csrfToken, err := generateToken256()
	if err != nil {
		return nil, fmt.Errorf("generate csrf token: %w", err)
	}

	s := &Server{
		opts:         opts,
		app:          opts.AppService,
		config:       opts.ConfigService,
		sessions:     opts.SessionService,
		workspace:    opts.WorkspaceService,
		bus:          opts.EventBus,
		assetHandler: security.NewAssetHandler(opts.RootProvider),
		logger:       opts.Logger,
		sessionToken: sessionToken,
		csrfToken:    csrfToken,
		done:         make(chan struct{}),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/events", s.handleSSE)
	mux.HandleFunc("/api/", s.handleRPC)
	mux.HandleFunc("/assets/", s.handleAssets)
	mux.HandleFunc("/", s.handleStatic)

	s.httpServer = &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	return s, nil
}

// Start binds strictly to 127.0.0.1 and begins serving in a background goroutine.
func (s *Server) Start() error {
	addr := net.JoinHostPort("127.0.0.1", strconv.Itoa(s.opts.Port))
	ln, err := net.Listen("tcp4", addr)
	if err != nil {
		return err
	}
	s.listener = ln
	if tcpAddr, ok := ln.Addr().(*net.TCPAddr); ok {
		s.port = tcpAddr.Port
	}
	go func() {
		if err := s.httpServer.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			s.logger.Error("http server error", "component", "http", "err", err)
		}
	}()
	// Never log the session token!
	s.logger.Info("local server started", "component", "http", "addr", s.BaseURL())
	return nil
}

// Shutdown closes SSE streams and stops the HTTP server gracefully.
func (s *Server) Shutdown(ctx context.Context) error {
	s.closeOnce.Do(func() {
		close(s.done)
	})
	return s.httpServer.Shutdown(ctx)
}

// BaseURL returns http://127.0.0.1:<port> (without any token).
func (s *Server) BaseURL() string {
	return "http://127.0.0.1:" + s.portString()
}

// AuthURL returns the initial authenticated launch URL containing the ephemeral session token.
func (s *Server) AuthURL() string {
	return s.BaseURL() + "/?token=" + s.sessionToken
}

// SessionToken returns the ephemeral 256-bit session token (for in-process tests or stdout printing only).
func (s *Server) SessionToken() string {
	return s.sessionToken
}

func (s *Server) portString() string {
	if s.port == 0 {
		return ""
	}
	return strconv.Itoa(s.port)
}

func (s *Server) handleAssets(w http.ResponseWriter, r *http.Request) {
	if !s.authorize(r, false) {
		writeForbidden(w)
		return
	}
	s.assetHandler.ServeHTTP(w, r)
}

func (s *Server) handleStatic(w http.ResponseWriter, r *http.Request) {
	if !s.isAllowedHost(r.Host) {
		writeForbidden(w)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Token exchange: GET /?token=<sessionToken> -> HttpOnly SameSite=Strict cookie + 303 redirect.
	if qToken := r.URL.Query().Get("token"); qToken != "" {
		if !constantTimeMatch(qToken, s.sessionToken) {
			writeForbidden(w)
			return
		}
		s.setAuthCookies(w)
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		cleanPath := r.URL.Path
		if cleanPath == "" || strings.HasPrefix(cleanPath, "//") {
			cleanPath = "/"
		}
		http.Redirect(w, r, cleanPath, http.StatusSeeOther)
		return
	}

	if s.opts.StaticFS == nil {
		setHTMLSecurityHeaders(w)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = fmt.Fprintf(w, fallbackHTML, brand.Name, brand.Name)
		return
	}

	// Serve static assets from embedded/provided fs.FS with SPA fallback to index.html.
	reqPath := strings.TrimPrefix(r.URL.Path, "/")
	if reqPath == "" {
		reqPath = "index.html"
	}
	if reqPath != "index.html" {
		if f, err := s.opts.StaticFS.Open(reqPath); err == nil {
			info, statErr := f.Stat()
			_ = f.Close()
			if statErr == nil && !info.IsDir() {
				low := strings.ToLower(reqPath)
				switch {
				case strings.HasSuffix(low, ".html"), strings.HasSuffix(low, ".htm"):
					setHTMLSecurityHeaders(w)
				case strings.HasSuffix(low, ".svg"):
					w.Header().Set("Content-Security-Policy", "default-src 'none'")
					w.Header().Set("X-Content-Type-Options", "nosniff")
				default:
					w.Header().Set("X-Content-Type-Options", "nosniff")
				}
				http.FileServer(http.FS(s.opts.StaticFS)).ServeHTTP(w, r)
				return
			}
		}
	}

	indexBytes, err := fs.ReadFile(s.opts.StaticFS, "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	setHTMLSecurityHeaders(w)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(indexBytes)
}

const fallbackHTML = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>%s — Servidor local</title>
</head>
<body>
  <main>
    <h1>%s — Servidor local ativo</h1>
    <p>O núcleo Go está em execução em 127.0.0.1. O frontend será acoplado na tarefa #198.</p>
  </main>
</body>
</html>
`
