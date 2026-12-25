package theme

import (
	"fmt"
	"strconv"
	"strings"
)

// ParseKDEGlobals extracts color scheme hint and basic Breeze/Qt colors from kdeglobals content.
func ParseKDEGlobals(content []byte) (RawPalette, ColorScheme, bool) {
	var raw RawPalette
	var scheme ColorScheme
	var hasScheme bool
	section := ""

	lines := strings.Split(string(content), "\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, ";") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			section = strings.TrimSpace(line[1 : len(line)-1])
			continue
		}
		idx := strings.IndexByte(line, '=')
		if idx <= 0 {
			continue
		}
		key := strings.TrimSpace(line[:idx])
		val := strings.TrimSpace(line[idx+1:])

		switch section {
		case "General":
			switch key {
			case "ColorScheme":
				low := strings.ToLower(val)
				if strings.Contains(low, "dark") {
					scheme = ColorSchemeDark
					hasScheme = true
				} else if strings.Contains(low, "light") {
					scheme = ColorSchemeLight
					hasScheme = true
				}
			case "AccentColor":
				if norm, ok := parseKDERTriplet(val); ok {
					raw.Accent = norm
				}
			}
		case "Colors:Selection":
			if key == "BackgroundNormal" && raw.Accent == "" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.Accent = norm
				}
			} else if key == "ForegroundNormal" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.OnAccent = norm
				}
			}
		case "Colors:View":
			if key == "BackgroundNormal" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.BgContent = norm
				}
			} else if key == "ForegroundNormal" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.Fg = norm
				}
			}
		case "Colors:Window":
			if key == "BackgroundNormal" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.BgChrome = norm
				}
			} else if key == "ForegroundNormal" && raw.Fg == "" {
				if norm, ok := parseKDERTriplet(val); ok {
					raw.Fg = norm
				}
			}
		}
	}

	if !hasScheme && raw.BgContent != "" {
		if rgb, ok := ParseHexOrRGB(raw.BgContent); ok {
			if RelativeLuminance(rgb) < 0.3 {
				scheme = ColorSchemeDark
			} else {
				scheme = ColorSchemeLight
			}
			hasScheme = true
		}
	}

	return raw, scheme, hasScheme
}

func parseKDERTriplet(val string) (string, bool) {
	parts := strings.Split(val, ",")
	if len(parts) < 3 || len(parts) > 4 {
		return "", false
	}
	if len(parts) == 4 {
		alpha, err := strconv.Atoi(strings.TrimSpace(parts[3]))
		if err != nil || alpha != 255 {
			return "", false
		}
	}
	var nums [3]int
	for i := 0; i < 3; i++ {
		n, err := strconv.Atoi(strings.TrimSpace(parts[i]))
		if err != nil || n < 0 || n > 255 {
			return "", false
		}
		nums[i] = n
	}
	return fmt.Sprintf("rgb(%d, %d, %d)", nums[0], nums[1], nums[2]), true
}
