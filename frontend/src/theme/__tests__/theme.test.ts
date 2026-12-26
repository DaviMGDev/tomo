import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, meetsWCAGAA, parseColor, parseColorOver, pickOnAccent } from '../contrast';
import {
  resolveColorScheme,
  resolveEffectiveTheme,
  resolveVisualStyle,
  validateAdaptedPalette,
} from '../resolve';
import type { AppearanceConfig, SystemTheme } from '../../services/transport';

const THEMES_DIR = resolve(process.cwd(), 'src/styles/themes');
const THEME_NAMES = ['tomo', 'fluent', 'gtk', 'qt'] as const;

function parseThemeVars(css: string, selectorRegex: RegExp): Record<string, string> {
  const match = css.match(selectorRegex);
  const block = match?.[1];
  if (!block) {
    throw new Error(`Seletor não encontrado: ${selectorRegex}`);
  }
  const vars: Record<string, string> = {};
  const propRe = /(--tomo-[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const m of block.matchAll(propRe)) {
    const k = m[1];
    const v = m[2];
    if (k && v) {
      vars[k] = v.trim();
    }
  }
  return vars;
}

function getRatio(vars: Record<string, string>, fgKey: string, bgKey: string): number {
  const bgRaw = vars[bgKey];
  const fgRaw = vars[fgKey];
  if (!bgRaw) throw new Error(`Variável ausente: ${bgKey}`);
  if (!fgRaw) throw new Error(`Variável ausente: ${fgKey}`);
  const bg = parseColor(bgRaw);
  if (!bg) throw new Error(`Cor inválida para ${bgKey}: ${bgRaw}`);
  const fg = parseColorOver(fgRaw, bg);
  if (!fg) throw new Error(`Cor inválida para ${fgKey}: ${fgRaw}`);
  return contrastRatio(fg, bg);
}

describe('theme contrast & resolution', () => {
  it('resolveVisualStyle respects auto vs explicit style', () => {
    expect(resolveVisualStyle('auto', 'gtk')).toBe('gtk');
    expect(resolveVisualStyle('auto', 'qt')).toBe('qt');
    expect(resolveVisualStyle('auto', 'fluent')).toBe('fluent');
    expect(resolveVisualStyle('auto', undefined)).toBe('tomo');
    expect(resolveVisualStyle('fluent', 'gtk')).toBe('fluent');
  });

  it('resolveColorScheme prioritizes explicit mode over system and browser', () => {
    const sys: SystemTheme = { colorScheme: 'dark', suggestedStyle: 'gtk' };
    expect(resolveColorScheme('light', sys, true)).toBe('light');
    expect(resolveColorScheme('dark', { colorScheme: 'light', suggestedStyle: 'qt' }, false)).toBe(
      'dark',
    );
    expect(resolveColorScheme('system', sys, false)).toBe('dark');
    expect(resolveColorScheme('system', null, true)).toBe('dark');
    expect(resolveColorScheme('system', null, false)).toBe('light');
  });

  it('validateAdaptedPalette falls back on invalid or low-contrast palette', () => {
    expect(
      validateAdaptedPalette({
        bgContent: '#ffffff',
        fg: '#cccccc',
      }),
    ).toEqual({ palette: null, fellBack: true });

    expect(
      validateAdaptedPalette({
        accent: 'not-a-color',
      }),
    ).toEqual({ palette: null, fellBack: true });

    const adapted = validateAdaptedPalette(
      {
        accent: '#62a0ea',
        onAccent: '#ffffff',
        bgContent: '#1e1e1e',
        bgChrome: '#242424',
        fg: '#f2f2f2',
      },
      'dark',
    );
    expect(adapted.fellBack).toBe(false);
    expect(adapted.palette).not.toBeNull();
    expect(adapted.palette?.onAccent).toBeTruthy();
    const acc = parseColor(adapted.palette!.accent!)!;
    const onAcc = parseColor(adapted.palette!.onAccent!)!;
    expect(meetsWCAGAA(onAcc, acc)).toBe(true);

    // Opposite polarity (light palette when dark scheme is active) must fall back.
    expect(
      validateAdaptedPalette(
        {
          bgContent: '#ffffff',
          bgChrome: '#f3f3f3',
          fg: '#1a1a1a',
        },
        'dark',
      ),
    ).toEqual({ palette: null, fellBack: true });

    // Low-contrast accent against bgContent must fall back.
    expect(
      validateAdaptedPalette(
        {
          accent: '#88aadd',
          bgContent: '#ffffff',
          fg: '#1a1a1a',
        },
        'light',
      ),
    ).toEqual({ palette: null, fellBack: true });
  });

  it('pickOnAccent always produces AA contrast when possible', () => {
    const blue = parseColor('#3584e4')!;
    const chosen = pickOnAccent(blue);
    expect(meetsWCAGAA(chosen, blue)).toBe(true);
  });

  it('resolveEffectiveTheme ignores system palette when adaptSystemColors is false', () => {
    const appearance: AppearanceConfig = {
      style: 'auto',
      theme: 'system',
      adaptSystemColors: false,
      readingWidth: '720',
      readingFontSize: 16,
      editorFontSize: 14,
      uiZoom: 100,
    };
    const effective = resolveEffectiveTheme(
      appearance,
      {
        colorScheme: 'dark',
        suggestedStyle: 'qt',
        palette: { accent: '#123456', bgContent: '#000000', fg: '#ffffff' },
      },
      false,
    );
    expect(effective.style).toBe('qt');
    expect(effective.colorScheme).toBe('dark');
    expect(effective.adaptedPalette).toBeNull();
  });

  for (const name of THEME_NAMES) {
    for (const scheme of ['light', 'dark'] as const) {
      it(`${name}.css (${scheme}) meets WCAG AA >= 4.5:1 on key semantic pairs`, () => {
        const css = readFileSync(resolve(THEMES_DIR, `${name}.css`), 'utf8');
        const re =
          scheme === 'light'
            ? new RegExp(
                `:root\\[data-style='${name}'\\]\\[data-color-scheme='light'\\]\\s*\\{([^}]+)\\}`,
              )
            : new RegExp(
                `:root\\[data-style='${name}'\\]\\[data-color-scheme='dark'\\]\\s*\\{([^}]+)\\}`,
              );
        const vars = parseThemeVars(css, re);

        const pairs: [string, string][] = [
          ['--tomo-fg', '--tomo-bg-content'],
          ['--tomo-fg', '--tomo-bg-chrome'],
          ['--tomo-fg', '--tomo-bg-surface'],
          ['--tomo-fg-2', '--tomo-bg-content'],
          ['--tomo-fg-2', '--tomo-bg-chrome'],
          ['--tomo-fg-3', '--tomo-bg-content'],
          ['--tomo-fg-3', '--tomo-bg-chrome'],
          ['--tomo-on-accent', '--tomo-accent'],
          ['--tomo-accent', '--tomo-accent-soft'],
          ['--tomo-accent', '--tomo-bg-hover'],
          ['--tomo-success', '--tomo-success-soft'],
          ['--tomo-warning', '--tomo-warning-soft'],
          ['--tomo-danger', '--tomo-danger-soft'],
          ['--tomo-bg-content', '--tomo-danger'],
          ['--tomo-syn-key', '--tomo-syn-code-bg'],
          ['--tomo-syn-string', '--tomo-syn-code-bg'],
          ['--tomo-syn-keyword', '--tomo-syn-code-bg'],
        ];

        for (const [fgKey, bgKey] of pairs) {
          const ratio = getRatio(vars, fgKey, bgKey);
          expect(
            ratio,
            `${name}/${scheme} ${fgKey} (${vars[fgKey]}) sobre ${bgKey} (${vars[bgKey]}) = ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});
