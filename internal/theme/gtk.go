package theme

import (
	"regexp"
	"strings"
)

var gtkDefineColorRe = regexp.MustCompile(`(?m)^\s*@define-color\s+([a-zA-Z0-9_-]+)\s+([^\r\n;]+);`)

// ParseGTKColors extracts key libadwaita/GTK named colors from gtk.css content.
func ParseGTKColors(content []byte) RawPalette {
	var raw RawPalette
	matches := gtkDefineColorRe.FindAllSubmatch(content, -1)
	for _, m := range matches {
		name := strings.ToLower(string(m[1]))
		val := strings.TrimSpace(string(m[2]))
		switch name {
		case "accent_bg_color", "accent_color":
			if raw.Accent == "" || name == "accent_bg_color" {
				raw.Accent = val
			}
		case "accent_fg_color":
			raw.OnAccent = val
		case "view_bg_color":
			raw.BgContent = val
		case "window_bg_color":
			raw.BgChrome = val
		case "window_fg_color", "view_fg_color":
			if raw.Fg == "" || name == "window_fg_color" {
				raw.Fg = val
			}
		}
	}
	return raw
}
