package httptransport

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/DaviMGDev/tomo/internal/config"
	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/sessions"
	"github.com/DaviMGDev/tomo/internal/theme"
	"github.com/DaviMGDev/tomo/services"
)

type testRootProvider struct {
	key string
	abs string
}

func (p testRootProvider) ActiveRoot() (string, string, bool) {
	return p.key, p.abs, p.abs != ""
}

func startTestServer(t *testing.T, rootDir string) (*Server, *services.EventBus) {
	t.Helper()
	bus := services.NewEventBus()
	dataDir := t.TempDir()
	cfgSvc := services.NewConfigService(config.NewStore(dataDir, nil), nil)
	sessSvc := services.NewSessionService(sessions.NewStore(dataDir, nil), nil)
	app := services.NewAppService(services.AppOptions{
		Version:     "0.1.0-test",
		Commit:      "deadbeef",
		BuildDate:   "2026-12-25",
		RuntimeMode: services.RuntimeWeb,
		Dirs: platform.AppDirs{
			DataDir:  dataDir,
			CacheDir: t.TempDir(),
		},
		ThemeDetect: func() theme.SystemTheme {
			return theme.SystemTheme{
				ColorScheme:    theme.ColorSchemeDark,
				SuggestedStyle: theme.StyleTomo,
			}
		},
		ConfigService:  cfgSvc,
		SessionService: sessSvc,
	})
	srv, err := NewServer(Options{
		Host:           "127.0.0.1",
		Port:           0,
		AppService:     app,
		ConfigService:  cfgSvc,
		SessionService: sessSvc,
		EventBus:       bus,
		RootProvider:   testRootProvider{key: "rk1", abs: rootDir},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := srv.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	})
	return srv, bus
}

func TestRejectNonLoopbackBind(t *testing.T) {
	app := services.NewAppService(services.AppOptions{})
	for _, host := range []string{"0.0.0.0", "::", "example.com", "192.168.0.1"} {
		if _, err := NewServer(Options{Host: host, AppService: app}); err == nil {
			t.Errorf("expected bind host %q to be rejected", host)
		}
	}
}

func TestAuthHostOriginAndCSP(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "logo.png"), []byte("PNG"), 0o600); err != nil {
		t.Fatal(err)
	}
	srv, _ := startTestServer(t, root)
	client := &http.Client{
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}

	// HTML fallback includes strict Stage 1 CSP and security headers.
	respHTML, err := client.Get(srv.BaseURL() + "/")
	if err != nil {
		t.Fatal(err)
	}
	_ = respHTML.Body.Close()
	if respHTML.StatusCode != http.StatusOK {
		t.Fatalf("GET / status = %d, want 200", respHTML.StatusCode)
	}
	csp := respHTML.Header.Get("Content-Security-Policy")
	if !strings.Contains(csp, "default-src 'self'") || strings.Contains(csp, "unsafe-eval") {
		t.Fatalf("unexpected CSP: %q", csp)
	}
	if respHTML.Header.Get("Access-Control-Allow-Origin") == "*" {
		t.Fatal("wildcard CORS header must never be sent")
	}

	// Unauthenticated RPC -> 403
	respNoAuth, err := client.Post(srv.BaseURL()+"/api/AppService/Bootstrap", "application/json", strings.NewReader("{}"))
	if err != nil {
		t.Fatal(err)
	}
	_ = respNoAuth.Body.Close()
	if respNoAuth.StatusCode != http.StatusForbidden {
		t.Fatalf("unauthenticated RPC status = %d, want 403", respNoAuth.StatusCode)
	}

	// Wrong token -> 403
	reqBadTok, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{}"))
	reqBadTok.Header.Set("X-Tomo-Token", "wrong")
	respBadTok, err := client.Do(reqBadTok)
	if err != nil {
		t.Fatal(err)
	}
	_ = respBadTok.Body.Close()
	if respBadTok.StatusCode != http.StatusForbidden {
		t.Fatalf("wrong token RPC status = %d, want 403", respBadTok.StatusCode)
	}

	// External Origin even with valid token -> 403
	reqEvilOrigin, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{}"))
	reqEvilOrigin.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqEvilOrigin.Header.Set("Origin", "https://evil.example")
	respEvilOrigin, err := client.Do(reqEvilOrigin)
	if err != nil {
		t.Fatal(err)
	}
	_ = respEvilOrigin.Body.Close()
	if respEvilOrigin.StatusCode != http.StatusForbidden {
		t.Fatalf("external origin RPC status = %d, want 403", respEvilOrigin.StatusCode)
	}

	// External Host header (DNS rebinding) even with valid token -> 403
	reqEvilHost, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{}"))
	reqEvilHost.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqEvilHost.Host = "evil.example"
	respEvilHost, err := client.Do(reqEvilHost)
	if err != nil {
		t.Fatal(err)
	}
	_ = respEvilHost.Body.Close()
	if respEvilHost.StatusCode != http.StatusForbidden {
		t.Fatalf("external host RPC status = %d, want 403", respEvilHost.StatusCode)
	}

	// Valid header token RPC -> 200
	reqOK, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{}"))
	reqOK.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqOK.Header.Set("Origin", srv.BaseURL())
	reqOK.Header.Set("Content-Type", "application/json")
	respOK, err := client.Do(reqOK)
	if err != nil {
		t.Fatal(err)
	}
	defer respOK.Body.Close()
	if respOK.StatusCode != http.StatusOK {
		t.Fatalf("valid RPC status = %d, want 200", respOK.StatusCode)
	}
	var env services.Result[services.BootstrapPayload]
	if err := json.NewDecoder(respOK.Body).Decode(&env); err != nil {
		t.Fatal(err)
	}
	if !env.OK || env.Value.Version != "0.1.0-test" || env.Value.Runtime != services.RuntimeWeb {
		t.Fatalf("unexpected Bootstrap envelope: %+v", env)
	}

	// Invalid query token -> 403
	respBadQ, err := client.Get(srv.BaseURL() + "/?token=invalid")
	if err != nil {
		t.Fatal(err)
	}
	_ = respBadQ.Body.Close()
	if respBadQ.StatusCode != http.StatusForbidden {
		t.Fatalf("invalid query token status = %d, want 403", respBadQ.StatusCode)
	}

	// Valid token exchange sets HttpOnly SameSite=Strict session cookie + CSRF cookie and redirects 303.
	respExch, err := client.Get(srv.AuthURL())
	if err != nil {
		t.Fatal(err)
	}
	_ = respExch.Body.Close()
	if respExch.StatusCode != http.StatusSeeOther || respExch.Header.Get("Location") != "/" {
		t.Fatalf("token exchange status=%d loc=%q, want 303 /", respExch.StatusCode, respExch.Header.Get("Location"))
	}
	var sessionCookie, csrfCookie *http.Cookie
	for _, c := range respExch.Cookies() {
		switch c.Name {
		case sessionCookieName:
			sessionCookie = c
		case csrfCookieName:
			csrfCookie = c
		}
	}
	if sessionCookie == nil || !sessionCookie.HttpOnly || sessionCookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("invalid session cookie: %+v", sessionCookie)
	}
	if csrfCookie == nil || csrfCookie.HttpOnly || csrfCookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("invalid csrf cookie: %+v", csrfCookie)
	}

	// Cookie without CSRF header on POST -> 403
	reqNoCSRF, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Ready", strings.NewReader("{}"))
	reqNoCSRF.AddCookie(sessionCookie)
	respNoCSRF, err := client.Do(reqNoCSRF)
	if err != nil {
		t.Fatal(err)
	}
	_ = respNoCSRF.Body.Close()
	if respNoCSRF.StatusCode != http.StatusForbidden {
		t.Fatalf("cookie POST without CSRF status = %d, want 403", respNoCSRF.StatusCode)
	}

	// Cookie + CSRF header on POST -> 200
	reqCSRF, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Ready", strings.NewReader("{}"))
	reqCSRF.AddCookie(sessionCookie)
	reqCSRF.Header.Set("X-Tomo-CSRF", csrfCookie.Value)
	reqCSRF.Header.Set("Content-Type", "application/json")
	respCSRF, err := client.Do(reqCSRF)
	if err != nil {
		t.Fatal(err)
	}
	_ = respCSRF.Body.Close()
	if respCSRF.StatusCode != http.StatusOK {
		t.Fatalf("cookie+CSRF POST status = %d, want 200", respCSRF.StatusCode)
	}

	// Origin: null -> 403
	reqNullOrigin, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Ready", strings.NewReader("{}"))
	reqNullOrigin.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqNullOrigin.Header.Set("Origin", "null")
	respNullOrigin, err := client.Do(reqNullOrigin)
	if err != nil {
		t.Fatal(err)
	}
	_ = respNullOrigin.Body.Close()
	if respNullOrigin.StatusCode != http.StatusForbidden {
		t.Fatalf("null origin status = %d, want 403", respNullOrigin.StatusCode)
	}

	// Sec-Fetch-Site: cross-site with cookie -> 403
	reqCrossSite, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Ready", strings.NewReader("{}"))
	reqCrossSite.AddCookie(sessionCookie)
	reqCrossSite.Header.Set("X-Tomo-CSRF", csrfCookie.Value)
	reqCrossSite.Header.Set("Sec-Fetch-Site", "cross-site")
	respCrossSite, err := client.Do(reqCrossSite)
	if err != nil {
		t.Fatal(err)
	}
	_ = respCrossSite.Body.Close()
	if respCrossSite.StatusCode != http.StatusForbidden {
		t.Fatalf("cross-site cookie status = %d, want 403", respCrossSite.StatusCode)
	}

	// Invalid JSON -> 400 INVALID_ARGS
	reqBadJSON, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{bad"))
	reqBadJSON.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqBadJSON.Header.Set("Content-Type", "application/json")
	respBadJSON, err := client.Do(reqBadJSON)
	if err != nil {
		t.Fatal(err)
	}
	_ = respBadJSON.Body.Close()
	if respBadJSON.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid JSON status = %d, want 400", respBadJSON.StatusCode)
	}

	// Invalid Content-Type with body -> 400
	reqBadCT, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+"/api/AppService/Bootstrap", strings.NewReader("{}"))
	reqBadCT.Header.Set("X-Tomo-Token", srv.SessionToken())
	reqBadCT.Header.Set("Content-Type", "text/plain")
	respBadCT, err := client.Do(reqBadCT)
	if err != nil {
		t.Fatal(err)
	}
	_ = respBadCT.Body.Close()
	if respBadCT.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid Content-Type status = %d, want 400", respBadCT.StatusCode)
	}

	// Asset route requires auth.
	respAssetNoAuth, err := client.Get(srv.BaseURL() + "/assets/rk1/logo.png")
	if err != nil {
		t.Fatal(err)
	}
	_ = respAssetNoAuth.Body.Close()
	if respAssetNoAuth.StatusCode != http.StatusForbidden {
		t.Fatalf("unauthenticated asset status = %d, want 403", respAssetNoAuth.StatusCode)
	}

	reqAssetOK, _ := http.NewRequest(http.MethodGet, srv.BaseURL()+"/assets/rk1/logo.png", nil)
	reqAssetOK.AddCookie(sessionCookie)
	respAssetOK, err := client.Do(reqAssetOK)
	if err != nil {
		t.Fatal(err)
	}
	defer respAssetOK.Body.Close()
	body, _ := io.ReadAll(respAssetOK.Body)
	if respAssetOK.StatusCode != http.StatusOK || string(body) != "PNG" {
		t.Fatalf("authenticated asset status=%d body=%q", respAssetOK.StatusCode, string(body))
	}
}

func TestSSEStream(t *testing.T) {
	srv, bus := startTestServer(t, t.TempDir())
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.BaseURL()+"/api/events", nil)
	req.Header.Set("X-Tomo-Token", srv.SessionToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("SSE status = %d, want 200", resp.StatusCode)
	}

	reader := bufio.NewReader(resp.Body)
	line1, err := reader.ReadString('\n')
	if err != nil || strings.TrimSpace(line1) != "event: connected" {
		t.Fatalf("expected connected event, got %q (err=%v)", line1, err)
	}
	// Consume data line and blank line.
	_, _ = reader.ReadString('\n')
	_, _ = reader.ReadString('\n')

	bus.Publish(services.Event{
		Name:       "app:systemThemeChanged",
		Payload:    map[string]string{"colorScheme": "dark"},
		Generation: 7,
	})

	evLine, err := reader.ReadString('\n')
	if err != nil || strings.TrimSpace(evLine) != "event: app:systemThemeChanged" {
		t.Fatalf("expected published event line, got %q (err=%v)", evLine, err)
	}
	dataLine, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(dataLine, `"colorScheme":"dark"`) {
		t.Fatalf("unexpected SSE data line: %q (err=%v)", dataLine, err)
	}
}

func TestConfigAndSessionRPC(t *testing.T) {
	srv, _ := startTestServer(t, t.TempDir())
	post := func(path, body string) (int, []byte) {
		t.Helper()
		req, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Tomo-Token", srv.SessionToken())
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, err := io.ReadAll(resp.Body)
		if err != nil {
			t.Fatal(err)
		}
		return resp.StatusCode, b
	}

	st, raw := post("/api/ConfigService/UpdateConfig", `{"appearance":{"style":"qt","theme":"dark","uiZoom":120}}`)
	if st != http.StatusOK || !strings.Contains(string(raw), `"style":"qt"`) || !strings.Contains(string(raw), `"uiZoom":120`) {
		t.Fatalf("UpdateConfig = %d %s", st, raw)
	}
	st, raw = post("/api/ConfigService/GetConfig", `{}`)
	if st != http.StatusOK || !strings.Contains(string(raw), `"style":"qt"`) {
		t.Fatalf("GetConfig = %d %s", st, raw)
	}
	st, raw = post("/api/ConfigService/ResetConfig", `{}`)
	if st != http.StatusOK || !strings.Contains(string(raw), `"style":"tomo"`) {
		t.Fatalf("ResetConfig = %d %s", st, raw)
	}
	st, _ = post("/api/ConfigService/UpdateConfig", `[]`)
	if st != http.StatusBadRequest {
		t.Fatalf("expected 400 on array patch, got %d", st)
	}

	st, raw = post("/api/SessionService/SaveSessions", `{"version":1,"folders":{"/a":{"displayPath":"/a","lastOpenedAt":10,"sidebar":{"visible":true,"width":320,"panel":"search"},"rightPanel":{"visible":false,"width":280,"panel":"backlinks"}}}}`)
	if st != http.StatusOK || !strings.Contains(string(raw), `"panel":"search"`) {
		t.Fatalf("SaveSessions = %d %s", st, raw)
	}
	st, raw = post("/api/SessionService/LoadSessions", `{}`)
	if st != http.StatusOK || !strings.Contains(string(raw), `"displayPath":"/a"`) {
		t.Fatalf("LoadSessions = %d %s", st, raw)
	}

	for _, bad := range []string{"", "null", "{}"} {
		st, _ = post("/api/SessionService/SaveSessions", bad)
		if st != http.StatusBadRequest {
			t.Fatalf("SaveSessions(%q) = %d, want 400", bad, st)
		}
	}

	// OpenExternal rejects javascript:, backslash hosts, and invalid mailto: URLs via Result error.
	for _, badURL := range []string{
		"javascript:alert(1)",
		`http://evil.com\@good.com`,
		"mailto:not-an-email",
	} {
		payload, _ := json.Marshal(map[string]string{"url": badURL})
		st, raw = post("/api/AppService/OpenExternal", string(payload))
		if st != http.StatusOK || !strings.Contains(string(raw), `"ok":false`) {
			t.Fatalf("expected OpenExternal(%q) rejection, got %d %s", badURL, st, raw)
		}
	}
}

func TestWorkspaceRPCAssetsAndSSE(t *testing.T) {
	bus := services.NewEventBus()
	dataDir := t.TempDir()
	cfgSvc := services.NewConfigService(config.NewStore(dataDir, nil), nil)
	wsSvc := services.NewWorkspaceService(config.NewStore(dataDir, nil), bus, nil)
	t.Cleanup(wsSvc.Close)

	app := services.NewAppService(services.AppOptions{
		RuntimeMode:   services.RuntimeWeb,
		Dirs:          platform.AppDirs{DataDir: dataDir, CacheDir: t.TempDir()},
		ConfigService: cfgSvc,
	})
	srv, err := NewServer(Options{
		Host:             "127.0.0.1",
		Port:             0,
		AppService:       app,
		ConfigService:    cfgSvc,
		WorkspaceService: wsSvc,
		EventBus:         bus,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := srv.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	})

	post := func(path, body string) (int, []byte) {
		t.Helper()
		req, _ := http.NewRequest(http.MethodPost, srv.BaseURL()+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Tomo-Token", srv.SessionToken())
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, b
	}

	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "img.png"), []byte("PNGWS"), 0o600); err != nil {
		t.Fatal(err)
	}
	openBody, _ := json.Marshal(map[string]string{"rootAbs": root, "mode": "folder"})
	st, raw := post("/api/WorkspaceService/OpenWorkspace", string(openBody))
	if st != http.StatusOK {
		t.Fatalf("OpenWorkspace status=%d body=%s", st, raw)
	}
	var openRes struct {
		OK    bool `json:"ok"`
		Value struct {
			RootKey string `json:"rootKey"`
		} `json:"value"`
	}
	if err := json.Unmarshal(raw, &openRes); err != nil || !openRes.OK || openRes.Value.RootKey == "" {
		t.Fatalf("unexpected OpenWorkspace response: %s", raw)
	}

	// Open SSE stream before creating an external file.
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	sseReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.BaseURL()+"/api/events", nil)
	sseReq.Header.Set("X-Tomo-Token", srv.SessionToken())
	sseResp, err := http.DefaultClient.Do(sseReq)
	if err != nil {
		t.Fatal(err)
	}
	defer sseResp.Body.Close()
	reader := bufio.NewReader(sseResp.Body)
	for i := 0; i < 3; i++ {
		_, _ = reader.ReadString('\n')
	}

	// Create note via RPC and verify ListDirectory + live assets + traversal 404.
	createBody, _ := json.Marshal(map[string]string{"rootKey": openRes.Value.RootKey, "dirRel": "", "name": "Guia"})
	st, raw = post("/api/WorkspaceService/CreateNote", string(createBody))
	if st != http.StatusOK || !strings.Contains(string(raw), `"Guia.md"`) {
		t.Fatalf("CreateNote status=%d body=%s", st, raw)
	}

	listBody, _ := json.Marshal(map[string]string{"rootKey": openRes.Value.RootKey, "relDir": ""})
	st, raw = post("/api/WorkspaceService/ListDirectory", string(listBody))
	if st != http.StatusOK || !strings.Contains(string(raw), `"Guia.md"`) {
		t.Fatalf("ListDirectory status=%d body=%s", st, raw)
	}

	assetReq, _ := http.NewRequest(http.MethodGet, srv.BaseURL()+"/assets/"+openRes.Value.RootKey+"/img.png", nil)
	assetReq.Header.Set("X-Tomo-Token", srv.SessionToken())
	assetResp, err := http.DefaultClient.Do(assetReq)
	if err != nil {
		t.Fatal(err)
	}
	assetBytes, _ := io.ReadAll(assetResp.Body)
	_ = assetResp.Body.Close()
	if assetResp.StatusCode != http.StatusOK || string(assetBytes) != "PNGWS" {
		t.Fatalf("asset status=%d body=%q", assetResp.StatusCode, string(assetBytes))
	}

	travReq, _ := http.NewRequest(http.MethodGet, srv.BaseURL()+"/assets/"+openRes.Value.RootKey+"/%2e%2e/secret.png", nil)
	travReq.Header.Set("X-Tomo-Token", srv.SessionToken())
	travResp, err := http.DefaultClient.Do(travReq)
	if err != nil {
		t.Fatal(err)
	}
	_ = travResp.Body.Close()
	if travResp.StatusCode != http.StatusNotFound {
		t.Fatalf("traversal status=%d, want 404", travResp.StatusCode)
	}

	// External file creation must trigger SSE fs:changed.
	if err := os.WriteFile(filepath.Join(root, "externa.md"), []byte("# externa"), 0o600); err != nil {
		t.Fatal(err)
	}
	found := false
	for !found {
		line, readErr := reader.ReadString('\n')
		if readErr != nil {
			t.Fatalf("timed out waiting for SSE fs:changed: %v", readErr)
		}
		if strings.TrimSpace(line) == "event: fs:changed" {
			data, _ := reader.ReadString('\n')
			if strings.Contains(data, "externa.md") {
				found = true
			}
		}
	}
}
