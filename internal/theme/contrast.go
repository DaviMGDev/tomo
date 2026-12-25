package theme

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// RGB represents an 8-bit sRGB color.
type RGB struct {
	R, G, B uint8
}

var (
	hex3Re = regexp.MustCompile(`^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$`)
	hex6Re = regexp.MustCompile(`^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$`)
	rgbRe  = regexp.MustCompile(`^rgb\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*\)$`)
)

// Hex returns the canonical uppercase #RRGGBB representation.
func (c RGB) Hex() string {
	return fmt.Sprintf("#%02X%02X%02X", c.R, c.G, c.B)
}

// ParseHexOrRGB strictly parses #rgb, #rrggbb, or rgb(r, g, b) values, rejecting CSS injection.
func ParseHexOrRGB(raw string) (RGB, bool) {
	s := strings.TrimSpace(raw)
	if len(s) == 0 || len(s) > 32 {
		return RGB{}, false
	}
	if m := hex3Re.FindStringSubmatch(s); m != nil {
		r, _ := strconv.ParseUint(m[1]+m[1], 16, 8)
		g, _ := strconv.ParseUint(m[2]+m[2], 16, 8)
		b, _ := strconv.ParseUint(m[3]+m[3], 16, 8)
		return RGB{R: uint8(r), G: uint8(g), B: uint8(b)}, true
	}
	if m := hex6Re.FindStringSubmatch(s); m != nil {
		r, _ := strconv.ParseUint(m[1], 16, 8)
		g, _ := strconv.ParseUint(m[2], 16, 8)
		b, _ := strconv.ParseUint(m[3], 16, 8)
		return RGB{R: uint8(r), G: uint8(g), B: uint8(b)}, true
	}
	if m := rgbRe.FindStringSubmatch(s); m != nil {
		r, errR := strconv.Atoi(m[1])
		g, errG := strconv.Atoi(m[2])
		b, errB := strconv.Atoi(m[3])
		if errR != nil || errG != nil || errB != nil || r > 255 || g > 255 || b > 255 {
			return RGB{}, false
		}
		return RGB{R: uint8(r), G: uint8(g), B: uint8(b)}, true
	}
	return RGB{}, false
}

func linearizeChannel(v uint8) float64 {
	s := float64(v) / 255.0
	if s <= 0.04045 {
		return s / 12.92
	}
	return math.Pow((s+0.055)/1.055, 2.4)
}

// RelativeLuminance calculates WCAG 2.1 relative luminance in [0, 1].
func RelativeLuminance(c RGB) float64 {
	return 0.2126*linearizeChannel(c.R) + 0.7152*linearizeChannel(c.G) + 0.0722*linearizeChannel(c.B)
}

// ContrastRatio returns the WCAG 2.1 contrast ratio between two sRGB colors.
func ContrastRatio(a, b RGB) float64 {
	la := RelativeLuminance(a)
	lb := RelativeLuminance(b)
	if la < lb {
		la, lb = lb, la
	}
	return (la + 0.05) / (lb + 0.05)
}

// MeetsWCAGAA reports whether the color pair meets WCAG AA normal text contrast (>= 4.5:1).
func MeetsWCAGAA(fg, bg RGB) bool {
	return ContrastRatio(fg, bg) >= 4.5
}

// MeetsWCAGAALarge reports whether the color pair meets WCAG AA large text contrast (>= 3.0:1).
func MeetsWCAGAALarge(fg, bg RGB) bool {
	return ContrastRatio(fg, bg) >= 3.0
}

// PickOnAccent selects ink meeting WCAG AA (>= 4.5:1), preferring #FFFFFF or #0B1020
// before falling back to #000000, or the highest-contrast candidate if none reach AA.
func PickOnAccent(accent RGB) RGB {
	candidates := []RGB{
		{255, 255, 255},
		{11, 16, 32},
		{0, 0, 0},
	}
	best := candidates[0]
	bestRatio := ContrastRatio(best, accent)
	if bestRatio >= 4.5 {
		return best
	}
	for _, c := range candidates[1:] {
		r := ContrastRatio(c, accent)
		if r >= 4.5 {
			return c
		}
		if r > bestRatio {
			best = c
			bestRatio = r
		}
	}
	return best
}

// SanitizePalette validates raw host theme colors and enforces WCAG AA contrast (SPEC R16).
// Returns (nil, false) when the adapted palette is empty, incomplete, or fails contrast requirements.
func SanitizePalette(raw RawPalette) (*Palette, bool) {
	var p Palette
	var accentRGB, onAccentRGB, bgContentRGB, bgChromeRGB, fgRGB RGB
	var hasAccent, hasOnAccent, hasBgContent, hasBgChrome, hasFg bool

	if raw.Accent != "" {
		accentRGB, hasAccent = ParseHexOrRGB(raw.Accent)
		if !hasAccent {
			return nil, false
		}
		p.Accent = accentRGB.Hex()
	}
	if raw.OnAccent != "" {
		onAccentRGB, hasOnAccent = ParseHexOrRGB(raw.OnAccent)
		if !hasOnAccent {
			return nil, false
		}
		p.OnAccent = onAccentRGB.Hex()
	}
	if raw.BgContent != "" {
		bgContentRGB, hasBgContent = ParseHexOrRGB(raw.BgContent)
		if !hasBgContent {
			return nil, false
		}
		p.BgContent = bgContentRGB.Hex()
	}
	if raw.BgChrome != "" {
		bgChromeRGB, hasBgChrome = ParseHexOrRGB(raw.BgChrome)
		if !hasBgChrome {
			return nil, false
		}
		p.BgChrome = bgChromeRGB.Hex()
	}
	if raw.Fg != "" {
		fgRGB, hasFg = ParseHexOrRGB(raw.Fg)
		if !hasFg {
			return nil, false
		}
		p.Fg = fgRGB.Hex()
	}

	// Reject incomplete pairs so an adapted color is never paired blindly with an opposite fallback.
	if hasOnAccent && !hasAccent {
		return nil, false
	}
	if hasFg && !hasBgContent && !hasBgChrome {
		return nil, false
	}
	if (hasBgContent || hasBgChrome) && !hasFg {
		return nil, false
	}

	if hasFg && hasBgContent && !MeetsWCAGAA(fgRGB, bgContentRGB) {
		return nil, false
	}
	if hasFg && hasBgChrome && !MeetsWCAGAA(fgRGB, bgChromeRGB) {
		return nil, false
	}
	if hasAccent {
		// Preserve valid host accent colors (e.g. GNOME Adwaita #3584E4) while enforcing >= 4.5:1 ink contrast.
		if !hasOnAccent || !MeetsWCAGAA(onAccentRGB, accentRGB) {
			onAccentRGB = PickOnAccent(accentRGB)
			p.OnAccent = onAccentRGB.Hex()
		}
		if !MeetsWCAGAA(onAccentRGB, accentRGB) {
			return nil, false
		}
	}
	if p == (Palette{}) {
		return nil, false
	}
	return &p, true
}
