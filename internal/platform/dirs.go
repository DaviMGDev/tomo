// Package platform encapsulates OS-specific paths, filesystem semantics, and desktop integration.
package platform

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/DaviMGDev/tomo/internal/brand"
)

// AppDirs holds all Tomo-managed directories outside user workspaces (SPEC §4.6).
type AppDirs struct {
	DataDir    string `json:"dataDir"`
	CacheDir   string `json:"cacheDir"`
	LogsDir    string `json:"logsDir"`
	BackupsDir string `json:"backupsDir"`
	IndexDir   string `json:"indexDir"`
}

// ResolveAppDirs resolves application directories for the current OS and environment.
func ResolveAppDirs() (AppDirs, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = ""
	}
	return ResolveAppDirsWithEnv(runtime.GOOS, os.Getenv, homeDir)
}

// ResolveAppDirsWithEnv resolves application directories purely from inputs for cross-platform testing.
func ResolveAppDirsWithEnv(goos string, getenv func(string) string, homeDir string) (AppDirs, error) {
	var dataDir, cacheDir string

	switch goos {
	case "windows":
		appData := strings.TrimSpace(getenv("APPDATA"))
		if appData == "" {
			if homeDir == "" {
				return AppDirs{}, errors.New("unable to determine Windows APPDATA directory")
			}
			appData = windowsJoin(homeDir, "AppData", "Roaming")
		}
		localAppData := strings.TrimSpace(getenv("LOCALAPPDATA"))
		if localAppData == "" {
			if homeDir == "" {
				return AppDirs{}, errors.New("unable to determine Windows LOCALAPPDATA directory")
			}
			localAppData = windowsJoin(homeDir, "AppData", "Local")
		}
		dataDir = windowsJoin(appData, brand.Name)
		cacheDir = windowsJoin(localAppData, brand.Name, "cache")
		return AppDirs{
			DataDir:    dataDir,
			CacheDir:   cacheDir,
			LogsDir:    windowsJoin(dataDir, "logs"),
			BackupsDir: windowsJoin(dataDir, "backups", "conflicts"),
			IndexDir:   windowsJoin(cacheDir, "index"),
		}, nil

	case "darwin":
		if homeDir == "" {
			return AppDirs{}, errors.New("unable to determine macOS home directory")
		}
		dataDir = filepath.Join(homeDir, "Library", "Application Support", brand.Name)
		cacheDir = filepath.Join(homeDir, "Library", "Caches", brand.Name)

	default:
		xdgConfig := strings.TrimSpace(getenv("XDG_CONFIG_HOME"))
		if xdgConfig != "" && strings.HasPrefix(xdgConfig, "/") {
			dataDir = filepath.Join(xdgConfig, brand.Slug)
		} else {
			if homeDir == "" {
				return AppDirs{}, errors.New("unable to determine XDG config directory")
			}
			dataDir = filepath.Join(homeDir, ".config", brand.Slug)
		}
		xdgCache := strings.TrimSpace(getenv("XDG_CACHE_HOME"))
		if xdgCache != "" && strings.HasPrefix(xdgCache, "/") {
			cacheDir = filepath.Join(xdgCache, brand.Slug)
		} else {
			if homeDir == "" {
				return AppDirs{}, errors.New("unable to determine XDG cache directory")
			}
			cacheDir = filepath.Join(homeDir, ".cache", brand.Slug)
		}
	}

	return AppDirs{
		DataDir:    dataDir,
		CacheDir:   cacheDir,
		LogsDir:    filepath.Join(dataDir, "logs"),
		BackupsDir: filepath.Join(dataDir, "backups", "conflicts"),
		IndexDir:   filepath.Join(cacheDir, "index"),
	}, nil
}

// CaseSensitiveFS reports whether the default filesystem on goos distinguishes case.
func CaseSensitiveFS(goos string) bool {
	return goos != "windows" && goos != "darwin"
}

func windowsJoin(parts ...string) string {
	cleaned := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimRight(p, `\/`)
		if p != "" {
			cleaned = append(cleaned, p)
		}
	}
	return strings.Join(cleaned, `\`)
}
