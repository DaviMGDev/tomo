package theme

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// DetectSystem inspects the current host OS and desktop environment safely.
func DetectSystem() SystemTheme {
	return Detect(runtime.GOOS, os.Getenv, os.ReadFile)
}

// Detect infers colorScheme, suggestedStyle, and optional sanitized palette purely from inputs.
func Detect(goos string, getenv func(string) string, readFile func(string) ([]byte, error)) SystemTheme {
	result := SystemTheme{
		ColorScheme:    ColorSchemeDark,
		SuggestedStyle: StyleTomo,
	}

	switch goos {
	case "windows":
		result.SuggestedStyle = StyleFluent
		result.ColorScheme = ColorSchemeLight
		return result

	case "darwin":
		result.SuggestedStyle = StyleTomo
		return result

	case "linux":
		desktop := strings.ToLower(strings.TrimSpace(getenv("XDG_CURRENT_DESKTOP")))
		session := strings.ToLower(strings.TrimSpace(getenv("DESKTOP_SESSION")))
		combined := desktop + ":" + session

		if strings.Contains(combined, "kde") || strings.Contains(combined, "plasma") || strings.Contains(combined, "lxqt") {
			result.SuggestedStyle = StyleQt
			if data, ok := readConfigFile(getenv, readFile, "kdeglobals"); ok {
				raw, scheme, hasScheme := ParseKDEGlobals(data)
				if hasScheme {
					result.ColorScheme = scheme
				}
				if p, ok := SanitizePalette(raw); ok {
					result.Palette = p
				}
			}
			return result
		}

		if strings.Contains(combined, "gnome") || strings.Contains(combined, "gtk") || strings.Contains(combined, "xfce") || strings.Contains(combined, "cinnamon") || strings.Contains(combined, "mate") || strings.Contains(combined, "budgie") {
			result.SuggestedStyle = StyleGTK
			if gtkTheme := strings.ToLower(getenv("GTK_THEME")); strings.Contains(gtkTheme, "dark") {
				result.ColorScheme = ColorSchemeDark
			} else if gtkTheme != "" {
				result.ColorScheme = ColorSchemeLight
			}
			if data, ok := readConfigFile(getenv, readFile, filepath.Join("gtk-4.0", "gtk.css")); ok {
				raw := ParseGTKColors(data)
				if p, ok := SanitizePalette(raw); ok {
					result.Palette = p
					if p.BgContent != "" {
						if bg, valid := ParseHexOrRGB(p.BgContent); valid {
							if RelativeLuminance(bg) < 0.3 {
								result.ColorScheme = ColorSchemeDark
							} else {
								result.ColorScheme = ColorSchemeLight
							}
						}
					}
				}
			}
			return result
		}

		return result

	default:
		return result
	}
}

func readConfigFile(getenv func(string) string, readFile func(string) ([]byte, error), rel string) ([]byte, bool) {
	if readFile == nil {
		return nil, false
	}
	base := strings.TrimSpace(getenv("XDG_CONFIG_HOME"))
	if base == "" || !strings.HasPrefix(base, "/") {
		home := strings.TrimSpace(getenv("HOME"))
		if home == "" {
			return nil, false
		}
		base = filepath.Join(home, ".config")
	}
	data, err := readFile(filepath.Join(base, rel))
	if err != nil || len(data) == 0 || len(data) > 256*1024 {
		return nil, false
	}
	return data, true
}
