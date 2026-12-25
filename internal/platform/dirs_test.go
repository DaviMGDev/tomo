package platform

import "testing"

func TestResolveAppDirsWithEnv(t *testing.T) {
	tests := []struct {
		name      string
		goos      string
		env       map[string]string
		home      string
		wantData  string
		wantCache string
		wantLogs  string
		wantBak   string
		wantIdx   string
		wantErr   bool
	}{
		{
			name: "windows explicit env",
			goos: "windows",
			env: map[string]string{
				"APPDATA":      `C:\Users\Davi\AppData\Roaming`,
				"LOCALAPPDATA": `C:\Users\Davi\AppData\Local`,
			},
			home:      `C:\Users\Davi`,
			wantData:  `C:\Users\Davi\AppData\Roaming\Tomo`,
			wantCache: `C:\Users\Davi\AppData\Local\Tomo\cache`,
			wantLogs:  `C:\Users\Davi\AppData\Roaming\Tomo\logs`,
			wantBak:   `C:\Users\Davi\AppData\Roaming\Tomo\backups\conflicts`,
			wantIdx:   `C:\Users\Davi\AppData\Local\Tomo\cache\index`,
		},
		{
			name:      "windows fallback from home",
			goos:      "windows",
			env:       map[string]string{},
			home:      `C:\Users\Davi`,
			wantData:  `C:\Users\Davi\AppData\Roaming\Tomo`,
			wantCache: `C:\Users\Davi\AppData\Local\Tomo\cache`,
			wantLogs:  `C:\Users\Davi\AppData\Roaming\Tomo\logs`,
			wantBak:   `C:\Users\Davi\AppData\Roaming\Tomo\backups\conflicts`,
			wantIdx:   `C:\Users\Davi\AppData\Local\Tomo\cache\index`,
		},
		{
			name: "linux explicit XDG",
			goos: "linux",
			env: map[string]string{
				"XDG_CONFIG_HOME": "/custom/config",
				"XDG_CACHE_HOME":  "/custom/cache",
			},
			home:      "/home/davi",
			wantData:  "/custom/config/tomo",
			wantCache: "/custom/cache/tomo",
			wantLogs:  "/custom/config/tomo/logs",
			wantBak:   "/custom/config/tomo/backups/conflicts",
			wantIdx:   "/custom/cache/tomo/index",
		},
		{
			name:      "linux default XDG ignores relative paths",
			goos:      "linux",
			env:       map[string]string{"XDG_CONFIG_HOME": "relative/dir", "XDG_CACHE_HOME": "rel/cache"},
			home:      "/home/davi",
			wantData:  "/home/davi/.config/tomo",
			wantCache: "/home/davi/.cache/tomo",
			wantLogs:  "/home/davi/.config/tomo/logs",
			wantBak:   "/home/davi/.config/tomo/backups/conflicts",
			wantIdx:   "/home/davi/.cache/tomo/index",
		},
		{
			name:      "darwin standard dirs",
			goos:      "darwin",
			env:       map[string]string{},
			home:      "/Users/davi",
			wantData:  "/Users/davi/Library/Application Support/Tomo",
			wantCache: "/Users/davi/Library/Caches/Tomo",
			wantLogs:  "/Users/davi/Library/Application Support/Tomo/logs",
			wantBak:   "/Users/davi/Library/Application Support/Tomo/backups/conflicts",
			wantIdx:   "/Users/davi/Library/Caches/Tomo/index",
		},
		{
			name:    "linux missing home and XDG",
			goos:    "linux",
			env:     map[string]string{},
			home:    "",
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ResolveAppDirsWithEnv(tc.goos, func(k string) string { return tc.env[k] }, tc.home)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %+v", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got.DataDir != tc.wantData || got.CacheDir != tc.wantCache || got.LogsDir != tc.wantLogs || got.BackupsDir != tc.wantBak || got.IndexDir != tc.wantIdx {
				t.Fatalf("got %+v, want data=%q cache=%q logs=%q backups=%q index=%q", got, tc.wantData, tc.wantCache, tc.wantLogs, tc.wantBak, tc.wantIdx)
			}
		})
	}
}

func TestCaseSensitiveFS(t *testing.T) {
	if CaseSensitiveFS("windows") {
		t.Fatal("windows should be case-insensitive")
	}
	if CaseSensitiveFS("darwin") {
		t.Fatal("darwin should default to case-insensitive")
	}
	if !CaseSensitiveFS("linux") {
		t.Fatal("linux should be case-sensitive")
	}
}

func TestValidateExternalURL(t *testing.T) {
	allowed := []string{
		"https://example.com/docs",
		"http://127.0.0.1:8080/page",
		"mailto:test@example.com",
	}
	for _, raw := range allowed {
		if _, err := ValidateExternalURL(raw); err != nil {
			t.Errorf("expected %q to be allowed, got %v", raw, err)
		}
	}

	denied := []string{
		"",
		"javascript:alert(1)",
		"vbscript:msgbox(1)",
		"data:text/html,<script>alert(1)</script>",
		"file:///etc/passwd",
		"https://",
		"mailto:",
		"https://example.com/\ninjected",
		"ftp://example.com/file",
	}
	for _, raw := range denied {
		if _, err := ValidateExternalURL(raw); err == nil {
			t.Errorf("expected %q to be denied", raw)
		}
	}
}
