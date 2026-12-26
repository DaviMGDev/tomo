import type {
  AppearanceConfig,
  ColorScheme,
  ResolvedStyle,
  SystemTheme,
  ThemePalette,
  VisualStyle,
} from '../services/transport';
import { meetsWCAGAA, parseColor, pickOnAccent, relativeLuminance, rgbToHex } from './contrast';

export interface EffectiveTheme {
  style: ResolvedStyle;
  colorScheme: ColorScheme;
  adaptedPalette: ThemePalette | null;
  usedFallback: boolean;
}

export function resolveVisualStyle(
  style: VisualStyle,
  suggestedStyle?: VisualStyle,
): ResolvedStyle {
  if (style === 'auto') {
    if (
      suggestedStyle === 'fluent' ||
      suggestedStyle === 'gtk' ||
      suggestedStyle === 'qt' ||
      suggestedStyle === 'tomo'
    ) {
      return suggestedStyle;
    }
    return 'tomo';
  }
  return style;
}

export function resolveColorScheme(
  mode: AppearanceConfig['theme'],
  systemTheme: SystemTheme | null | undefined,
  browserPrefersDark: boolean,
): ColorScheme {
  if (mode === 'light' || mode === 'dark') {
    return mode;
  }
  if (systemTheme?.colorScheme === 'light' || systemTheme?.colorScheme === 'dark') {
    return systemTheme.colorScheme;
  }
  return browserPrefersDark ? 'dark' : 'light';
}

function matchesPolarity(lum: number, scheme: ColorScheme): boolean {
  return scheme === 'dark' ? lum < 0.5 : lum >= 0.5;
}

export function validateAdaptedPalette(
  raw: ThemePalette | undefined | null,
  colorScheme?: ColorScheme,
): { palette: ThemePalette | null; fellBack: boolean } {
  if (!raw) {
    return { palette: null, fellBack: false };
  }
  const hasAny = Boolean(raw.accent || raw.onAccent || raw.bgContent || raw.bgChrome || raw.fg);
  if (!hasAny) {
    return { palette: null, fellBack: false };
  }

  const out: ThemePalette = {};
  const accent = raw.accent ? parseColor(raw.accent) : null;
  let onAccent = raw.onAccent ? parseColor(raw.onAccent) : null;
  const bgContent = raw.bgContent ? parseColor(raw.bgContent) : null;
  const bgChrome = raw.bgChrome ? parseColor(raw.bgChrome) : null;
  const fg = raw.fg ? parseColor(raw.fg) : null;

  if (raw.accent && !accent) return { palette: null, fellBack: true };
  if (raw.onAccent && !onAccent) return { palette: null, fellBack: true };
  if (raw.bgContent && !bgContent) return { palette: null, fellBack: true };
  if (raw.bgChrome && !bgChrome) return { palette: null, fellBack: true };
  if (raw.fg && !fg) return { palette: null, fellBack: true };

  if (onAccent && !accent) return { palette: null, fellBack: true };
  if (fg && !bgContent && !bgChrome) return { palette: null, fellBack: true };
  if ((bgContent || bgChrome) && !fg) return { palette: null, fellBack: true };

  if (colorScheme) {
    if (bgContent && !matchesPolarity(relativeLuminance(bgContent), colorScheme)) {
      return { palette: null, fellBack: true };
    }
    if (bgChrome && !matchesPolarity(relativeLuminance(bgChrome), colorScheme)) {
      return { palette: null, fellBack: true };
    }
  }

  if (fg && bgContent && !meetsWCAGAA(fg, bgContent)) {
    return { palette: null, fellBack: true };
  }
  if (fg && bgChrome && !meetsWCAGAA(fg, bgChrome)) {
    return { palette: null, fellBack: true };
  }

  if (accent) {
    const fallbackBg =
      colorScheme === 'dark' ? { r: 24, g: 24, b: 28 } : { r: 255, g: 255, b: 255 };
    const checkContentBg = bgContent ?? fallbackBg;
    if (!meetsWCAGAA(accent, checkContentBg)) {
      return { palette: null, fellBack: true };
    }
    if (bgChrome && !meetsWCAGAA(accent, bgChrome)) {
      return { palette: null, fellBack: true };
    }
    if (!onAccent || !meetsWCAGAA(onAccent, accent)) {
      onAccent = pickOnAccent(accent);
    }
    if (!meetsWCAGAA(onAccent, accent)) {
      return { palette: null, fellBack: true };
    }
    out.accent = rgbToHex(accent);
    out.onAccent = rgbToHex(onAccent);
  }
  if (bgContent) out.bgContent = rgbToHex(bgContent);
  if (bgChrome) out.bgChrome = rgbToHex(bgChrome);
  if (fg) out.fg = rgbToHex(fg);

  return {
    palette: Object.keys(out).length > 0 ? out : null,
    fellBack: false,
  };
}

export function resolveEffectiveTheme(
  appearance: AppearanceConfig,
  systemTheme: SystemTheme | null | undefined,
  browserPrefersDark: boolean,
): EffectiveTheme {
  const style = resolveVisualStyle(appearance.style, systemTheme?.suggestedStyle);
  const colorScheme = resolveColorScheme(appearance.theme, systemTheme, browserPrefersDark);

  if (!appearance.adaptSystemColors) {
    return { style, colorScheme, adaptedPalette: null, usedFallback: false };
  }
  const { palette, fellBack } = validateAdaptedPalette(systemTheme?.palette, colorScheme);
  return {
    style,
    colorScheme,
    adaptedPalette: palette,
    usedFallback: fellBack,
  };
}
