// Package theme detects host OS style/color preferences and sanitizes adaptive palettes with WCAG AA checks.
package theme

// ColorScheme represents light or dark appearance.
type ColorScheme string

const (
	ColorSchemeLight ColorScheme = "light"
	ColorSchemeDark  ColorScheme = "dark"
)

// VisualStyle identifies a supported Tomo theme family (SPEC §5.17).
type VisualStyle string

const (
	StyleTomo   VisualStyle = "tomo"
	StyleAuto   VisualStyle = "auto"
	StyleFluent VisualStyle = "fluent"
	StyleGTK    VisualStyle = "gtk"
	StyleQt     VisualStyle = "qt"
)

// Palette holds sanitized CSS color strings safe to expose as --tomo-* variables.
type Palette struct {
	Accent    string `json:"accent,omitempty"`
	OnAccent  string `json:"onAccent,omitempty"`
	BgContent string `json:"bgContent,omitempty"`
	BgChrome  string `json:"bgChrome,omitempty"`
	Fg        string `json:"fg,omitempty"`
}

// RawPalette carries untrusted color strings read from host theme files before validation.
type RawPalette struct {
	Accent    string
	OnAccent  string
	BgContent string
	BgChrome  string
	Fg        string
}

// SystemTheme is returned by AppService.GetSystemTheme and Bootstrap.
type SystemTheme struct {
	ColorScheme    ColorScheme `json:"colorScheme"`
	SuggestedStyle VisualStyle `json:"suggestedStyle"`
	Palette        *Palette    `json:"palette,omitempty"`
}
