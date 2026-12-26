import type { AppearanceConfig } from '../services/transport';
import type { EffectiveTheme } from './resolve';

const ADAPTED_VAR_KEYS = [
  '--tomo-accent',
  '--tomo-on-accent',
  '--tomo-focus-ring',
  '--tomo-bg-content',
  '--tomo-bg-chrome',
  '--tomo-fg',
] as const;

export function applyThemeToDocument(
  effective: EffectiveTheme,
  appearance: AppearanceConfig,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.style = effective.style;
  root.dataset.colorScheme = effective.colorScheme;

  for (const key of ADAPTED_VAR_KEYS) {
    root.style.removeProperty(key);
  }

  const p = effective.adaptedPalette;
  if (p) {
    if (p.accent) {
      root.style.setProperty('--tomo-accent', p.accent);
      root.style.setProperty('--tomo-focus-ring', p.accent);
    }
    if (p.onAccent) {
      root.style.setProperty('--tomo-on-accent', p.onAccent);
    }
    if (p.bgContent) {
      root.style.setProperty('--tomo-bg-content', p.bgContent);
    }
    if (p.bgChrome) {
      root.style.setProperty('--tomo-bg-chrome', p.bgChrome);
    }
    if (p.fg) {
      root.style.setProperty('--tomo-fg', p.fg);
    }
  }

  const widthValue = appearance.readingWidth === 'full' ? 'none' : `${appearance.readingWidth}px`;
  root.style.setProperty('--tomo-reading-width', widthValue);
  root.style.setProperty('--tomo-reading-font-size', `${appearance.readingFontSize}px`);
  root.style.setProperty('--tomo-editor-font-size', `${appearance.editorFontSize}px`);
  root.style.setProperty('--tomo-ui-zoom', `${appearance.uiZoom}%`);
  root.style.fontSize = `${(appearance.uiZoom / 100) * 16}px`;
}
