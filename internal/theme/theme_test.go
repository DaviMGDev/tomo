package theme

import (
	"errors"
	"math"
	"testing"
)

func TestParseHexOrRGB(t *testing.T) {
	valid := []struct {
		in   string
		want string
	}{
		{"#fff", "#FFFFFF"},
		{"#0aF", "#00AAFF"},
		{"#3584e4", "#3584E4"},
		{"  #1B1E20  ", "#1B1E20"},
		{"rgb(29, 153, 243)", "#1D99F3"},
		{"rgb(0,0,0)", "#000000"},
		{"rgb(255, 255, 255)", "#FFFFFF"},
	}
	for _, tc := range valid {
		got, ok := ParseHexOrRGB(tc.in)
		if !ok || got.Hex() != tc.want {
			t.Errorf("ParseHexOrRGB(%q) = (%v, %v), want (%q, true)", tc.in, got, ok, tc.want)
		}
	}

	invalid := []string{
		"",
		"red",
		"url(https://evil.example)",
		"#12345",
		"#123456; background: red",
		"rgb(256, 0, 0)",
		"rgb(-1, 0, 0)",
		"rgba(0,0,0,0.5)",
		"var(--other)",
	}
	for _, in := range invalid {
		if _, ok := ParseHexOrRGB(in); ok {
			t.Errorf("expected ParseHexOrRGB(%q) to fail", in)
		}
	}
}

func TestContrastRatioAndWCAG(t *testing.T) {
	black := RGB{0, 0, 0}
	white := RGB{255, 255, 255}
	ratio := ContrastRatio(black, white)
	if math.Abs(ratio-21.0) > 0.01 {
		t.Fatalf("expected contrast 21:1, got %f", ratio)
	}
	if !MeetsWCAGAA(black, white) {
		t.Fatal("black on white must meet WCAG AA")
	}
	grayLight := RGB{200, 200, 200}
	if MeetsWCAGAA(grayLight, white) {
		t.Fatal("light gray on white must fail WCAG AA normal text")
	}
	// Large text threshold check (3.0:1)
	midGray := RGB{130, 130, 130}
	if !MeetsWCAGAALarge(midGray, white) {
		t.Fatalf("expected midGray on white (%.2f) to meet large text AA", ContrastRatio(midGray, white))
	}
}

func TestSanitizePalette(t *testing.T) {
	p, ok := SanitizePalette(RawPalette{
		Accent:    "#1c71d8",
		BgContent: "#ffffff",
		BgChrome:  "#ebebeb",
		Fg:        "#2e3436",
	})
	if !ok || p == nil {
		t.Fatal("expected valid high-contrast palette to pass")
	}
	if p.OnAccent == "" {
		t.Fatal("expected PickOnAccent fallback")
	}

	// Low contrast fg/bg must fall back (R16).
	if p, ok := SanitizePalette(RawPalette{BgContent: "#ffffff", Fg: "#eeeeee"}); ok || p != nil {
		t.Fatal("expected low-contrast palette to be rejected")
	}

	// CSS injection must be rejected.
	if p, ok := SanitizePalette(RawPalette{Accent: "red; background:url(x)"}); ok || p != nil {
		t.Fatal("expected injected CSS value to be rejected")
	}

	// Empty palette returns false.
	if p, ok := SanitizePalette(RawPalette{}); ok || p != nil {
		t.Fatal("expected empty palette to return false")
	}

	// Incomplete pairs must be rejected.
	if _, ok := SanitizePalette(RawPalette{Fg: "#111111"}); ok {
		t.Fatal("expected Fg without BgContent/BgChrome to be rejected")
	}
	if _, ok := SanitizePalette(RawPalette{BgContent: "#ffffff"}); ok {
		t.Fatal("expected BgContent without Fg to be rejected")
	}
	if _, ok := SanitizePalette(RawPalette{OnAccent: "#ffffff"}); ok {
		t.Fatal("expected orphaned OnAccent without Accent to be rejected")
	}

	// KDE alpha != 255 or invalid alpha must be rejected.
	if _, ok := parseKDERTriplet("255,0,0,128"); ok {
		t.Fatal("expected translucent KDE color to be rejected")
	}
	if _, ok := parseKDERTriplet("255,0,0,abc"); ok {
		t.Fatal("expected invalid alpha KDE color to be rejected")
	}
	if got, ok := parseKDERTriplet("29,153,243,255"); !ok || got != "rgb(29, 153, 243)" {
		t.Fatalf("expected opaque 4-tuple KDE color to pass, got %q (%v)", got, ok)
	}
}

func TestDetect(t *testing.T) {
	// Windows -> fluent
	win := Detect("windows", func(string) string { return "" }, nil)
	if win.SuggestedStyle != StyleFluent {
		t.Fatalf("windows suggestedStyle = %q, want %q", win.SuggestedStyle, StyleFluent)
	}

	// macOS -> tomo
	mac := Detect("darwin", func(string) string { return "" }, nil)
	if mac.SuggestedStyle != StyleTomo {
		t.Fatalf("darwin suggestedStyle = %q, want %q", mac.SuggestedStyle, StyleTomo)
	}

	// Linux headless -> tomo
	headless := Detect("linux", func(string) string { return "" }, nil)
	if headless.SuggestedStyle != StyleTomo {
		t.Fatalf("headless linux suggestedStyle = %q, want %q", headless.SuggestedStyle, StyleTomo)
	}

	// Linux GNOME with gtk.css (#FFFFFF on #3584E4 is 3.77:1, so OnAccent is recomputed to #0B1020 at 5.02:1).
	gtkCSS := []byte(`
		@define-color accent_bg_color #3584e4;
		@define-color accent_fg_color #ffffff;
		@define-color view_bg_color #1e1e1e;
		@define-color window_bg_color #242424;
		@define-color window_fg_color #ffffff;
	`)
	gnome := Detect("linux", func(k string) string {
		switch k {
		case "XDG_CURRENT_DESKTOP":
			return "GNOME"
		case "XDG_CONFIG_HOME":
			return "/cfg"
		}
		return ""
	}, func(path string) ([]byte, error) {
		if path == "/cfg/gtk-4.0/gtk.css" {
			return gtkCSS, nil
		}
		return nil, errors.New("not found")
	})
	if gnome.SuggestedStyle != StyleGTK || gnome.ColorScheme != ColorSchemeDark || gnome.Palette == nil || gnome.Palette.Accent != "#3584E4" || gnome.Palette.OnAccent != "#0B1020" {
		t.Fatalf("unexpected gnome detection: %+v", gnome)
	}

	// Linux KDE with kdeglobals
	kdeGlobals := []byte(`
[General]
ColorScheme=BreezeDark
AccentColor=61,174,233

[Colors:View]
BackgroundNormal=27,30,32
ForegroundNormal=239,240,241

[Colors:Window]
BackgroundNormal=35,38,41

[Colors:Selection]
ForegroundNormal=13,27,36
`)
	kde := Detect("linux", func(k string) string {
		switch k {
		case "XDG_CURRENT_DESKTOP":
			return "KDE"
		case "HOME":
			return "/home/u"
		}
		return ""
	}, func(path string) ([]byte, error) {
		if path == "/home/u/.config/kdeglobals" {
			return kdeGlobals, nil
		}
		return nil, errors.New("not found")
	})
	if kde.SuggestedStyle != StyleQt || kde.ColorScheme != ColorSchemeDark || kde.Palette == nil || kde.Palette.Accent != "#3DAEE9" {
		t.Fatalf("unexpected kde detection: %+v", kde)
	}
}

func FuzzParseHexOrRGB(f *testing.F) {
	seeds := []string{"#fff", "#005fb8", "rgb(10, 20, 30)", "url(x)", "#gggggg", "rgb(999,0,0)", ""}
	for _, s := range seeds {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, input string) {
		rgb, ok := ParseHexOrRGB(input)
		if ok {
			hex := rgb.Hex()
			if len(hex) != 7 || hex[0] != '#' {
				t.Fatalf("invalid normalized hex %q for input %q", hex, input)
			}
		}
	})
}

func FuzzParseGTKColors(f *testing.F) {
	f.Add("@define-color accent_bg_color #3584e4;")
	f.Add("@define-color view_bg_color url(evil);")
	f.Fuzz(func(t *testing.T, input string) {
		raw := ParseGTKColors([]byte(input))
		p, ok := SanitizePalette(raw)
		if ok && p != nil {
			for _, c := range []string{p.Accent, p.OnAccent, p.BgContent, p.BgChrome, p.Fg} {
				if c != "" {
					if _, valid := ParseHexOrRGB(c); !valid {
						t.Fatalf("sanitized palette emitted invalid color %q", c)
					}
				}
			}
		}
	})
}

func FuzzParseKDEGlobals(f *testing.F) {
	f.Add("[General]\nColorScheme=BreezeLight\nAccentColor=29,153,243\n")
	f.Add("[Colors:View]\nBackgroundNormal=999,0,0\n")
	f.Fuzz(func(t *testing.T, input string) {
		raw, _, _ := ParseKDEGlobals([]byte(input))
		p, ok := SanitizePalette(raw)
		if ok && p != nil {
			for _, c := range []string{p.Accent, p.OnAccent, p.BgContent, p.BgChrome, p.Fg} {
				if c != "" {
					if _, valid := ParseHexOrRGB(c); !valid {
						t.Fatalf("sanitized kde palette emitted invalid color %q", c)
					}
				}
			}
		}
	})
}
