export interface RGB {
  r: number;
  g: number;
  b: number;
}

const HEX3_RE = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/;
const HEX6_RE = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/;
const RGB_RE =
  /^rgba?\(\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/;

export function parseColor(raw: string): RGB | null {
  const s = raw.trim();
  if (!s || s.length > 48) return null;

  const h3 = HEX3_RE.exec(s);
  if (h3 && h3[1] && h3[2] && h3[3]) {
    return {
      r: parseInt(h3[1] + h3[1], 16),
      g: parseInt(h3[2] + h3[2], 16),
      b: parseInt(h3[3] + h3[3], 16),
    };
  }
  const h6 = HEX6_RE.exec(s);
  if (h6 && h6[1] && h6[2] && h6[3]) {
    return {
      r: parseInt(h6[1], 16),
      g: parseInt(h6[2], 16),
      b: parseInt(h6[3], 16),
    };
  }
  const rgb = RGB_RE.exec(s);
  if (rgb && rgb[1] && rgb[2] && rgb[3]) {
    if (rgb[4] !== undefined && Number(rgb[4]) !== 1) {
      return null;
    }
    const r = Number(rgb[1]);
    const g = Number(rgb[2]);
    const b = Number(rgb[3]);
    if (r > 255 || g > 255 || b > 255) return null;
    return { r, g, b };
  }
  return null;
}

export function blendOver(fg: RGB, alpha: number, bg: RGB): RGB {
  return {
    r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
    g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
    b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
  };
}

export function parseColorOver(raw: string, bg: RGB): RGB | null {
  const s = raw.trim();
  const rgb = RGB_RE.exec(s);
  if (rgb && rgb[1] && rgb[2] && rgb[3] && rgb[4] !== undefined) {
    const r = Number(rgb[1]);
    const g = Number(rgb[2]);
    const b = Number(rgb[3]);
    const a = Number(rgb[4]);
    if (r > 255 || g > 255 || b > 255 || Number.isNaN(a) || a < 0 || a > 1) return null;
    return blendOver({ r, g, b }, a, bg);
  }
  return parseColor(s);
}

function linearize(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: RGB): number {
  return 0.2126 * linearize(color.r) + 0.7152 * linearize(color.g) + 0.0722 * linearize(color.b);
}

export function contrastRatio(a: RGB, b: RGB): number {
  let la = relativeLuminance(a);
  let lb = relativeLuminance(b);
  if (la < lb) {
    [la, lb] = [lb, la];
  }
  return (la + 0.05) / (lb + 0.05);
}

export function meetsWCAGAA(fg: RGB, bg: RGB): boolean {
  return contrastRatio(fg, bg) >= 4.5;
}

export function meetsWCAGAALarge(fg: RGB, bg: RGB): boolean {
  return contrastRatio(fg, bg) >= 3.0;
}

export function rgbToHex(c: RGB): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

export function pickOnAccent(accent: RGB): RGB {
  const candidates: RGB[] = [
    { r: 255, g: 255, b: 255 },
    { r: 11, g: 16, b: 32 },
    { r: 0, g: 0, b: 0 },
  ];
  let best = candidates[0]!;
  let bestRatio = contrastRatio(best, accent);
  if (bestRatio >= 4.5) return best;
  for (const candidate of candidates.slice(1)) {
    const ratio = contrastRatio(candidate, accent);
    if (ratio >= 4.5) return candidate;
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best;
}
