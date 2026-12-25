import * as Separator from '@radix-ui/react-separator';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FolderOpen,
  Laptop,
  Minus,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import type {
  BootstrapPayload,
  ColorScheme,
  ConnectionState,
  ResolvedStyle,
  ThemePalette,
  VisualStyle,
} from '../services/transport';
import type { AppPhase } from '../stores/appStore';

interface AppStatusShellProps {
  phase: AppPhase;
  connectionState: ConnectionState;
  bootstrap: BootstrapPayload | null;
  errorMessage: string | null;
  style: ResolvedStyle;
  colorScheme: ColorScheme;
  isRefreshingTheme: boolean;
  onToggleColorScheme: () => void;
  onRefreshTheme: () => void;
  onRetry: () => void;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function styleLabel(style: VisualStyle): string {
  switch (style) {
    case 'tomo':
      return ptBR.styles.tomo;
    case 'auto':
      return ptBR.styles.auto;
    case 'fluent':
      return ptBR.styles.fluent;
    case 'gtk':
      return ptBR.styles.gtk;
    case 'qt':
      return ptBR.styles.qt;
  }
}

function collectPaletteEntries(palette?: ThemePalette): Array<{ label: string; color: string }> {
  if (!palette) return [];
  const entries: Array<{ label: string; value?: string }> = [
    { label: ptBR.paletteTokens.accent, value: palette.accent },
    { label: ptBR.paletteTokens.onAccent, value: palette.onAccent },
    { label: ptBR.paletteTokens.bgContent, value: palette.bgContent },
    { label: ptBR.paletteTokens.bgChrome, value: palette.bgChrome },
    { label: ptBR.paletteTokens.fg, value: palette.fg },
  ];
  return entries.filter(
    (entry): entry is { label: string; color: string } =>
      typeof entry.value === 'string' && HEX_COLOR_RE.test(entry.value),
  );
}

export function AppStatusShell({
  phase,
  connectionState,
  bootstrap,
  errorMessage,
  style,
  colorScheme,
  isRefreshingTheme,
  onToggleColorScheme,
  onRefreshTheme,
  onRetry,
}: AppStatusShellProps) {
  const isDark = colorScheme === 'dark';
  const themeButtonLabel = isDark ? ptBR.actions.switchToLight : ptBR.actions.switchToDark;
  const paletteEntries = collectPaletteEntries(bootstrap?.systemTheme.palette);

  const capabilities = bootstrap
    ? [
        { label: ptBR.capabilities.windowControls, enabled: bootstrap.capabilities.windowControls },
        { label: ptBR.capabilities.nativeDialogs, enabled: bootstrap.capabilities.nativeDialogs },
        { label: ptBR.capabilities.singleInstance, enabled: bootstrap.capabilities.singleInstance },
        {
          label: ptBR.capabilities.defaultAppsSettings,
          enabled: bootstrap.capabilities.defaultAppsSettings,
        },
        { label: ptBR.capabilities.supportsMica, enabled: bootstrap.capabilities.supportsMica },
      ]
    : [];

  return (
    <Tooltip.Provider delayDuration={250}>
      <div className="tomo-shell">
        <a href="#main-content" className="skip-link visually-hidden">
          {ptBR.app.skipToContent}
        </a>

        <header className="tomo-header">
          <div className="tomo-brand">
            <span className="tomo-brand-mark" aria-hidden="true">
              <BookOpen size={17} strokeWidth={2} />
            </span>
            <span className="tomo-brand-name">{ptBR.app.name}</span>
            <span className="tomo-badge">{ptBR.app.stageBadge}</span>
          </div>

          <div className="tomo-header-actions">
            <span
              className={`tomo-badge ${
                phase === 'error'
                  ? 'tomo-badge--error'
                  : connectionState === 'connected'
                    ? 'tomo-badge--connected'
                    : 'tomo-badge--reconnecting'
              }`}
              role="status"
              aria-live="polite"
            >
              {phase === 'error' ? (
                <AlertCircle size={14} aria-hidden="true" />
              ) : connectionState === 'connected' ? (
                <Wifi size={14} aria-hidden="true" />
              ) : (
                <WifiOff size={14} aria-hidden="true" />
              )}
              <span>
                {phase === 'error'
                  ? ptBR.connection.error
                  : connectionState === 'connected'
                    ? ptBR.connection.connected
                    : ptBR.connection.reconnecting}
              </span>
            </span>

            <Separator.Root className="tomo-separator-vertical" orientation="vertical" decorative />

            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  className="tomo-button tomo-button--icon"
                  aria-label={themeButtonLabel}
                  onClick={onToggleColorScheme}
                >
                  {isDark ? (
                    <Sun size={16} aria-hidden="true" />
                  ) : (
                    <Moon size={16} aria-hidden="true" />
                  )}
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content className="tomo-tooltip" sideOffset={6}>
                  {themeButtonLabel}
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          </div>
        </header>

        <main id="main-content" className="tomo-main" tabIndex={-1}>
          <div className="tomo-hero">
            <div>
              <h1 id="page-title" className="tomo-hero-title" tabIndex={-1}>
                {ptBR.app.name}
              </h1>
              <p className="tomo-hero-lead">{ptBR.app.tagline}</p>
            </div>
            {phase === 'ready' && (
              <button
                type="button"
                className="tomo-button"
                disabled={isRefreshingTheme}
                onClick={onRefreshTheme}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>
                  {isRefreshingTheme ? ptBR.actions.refreshingTheme : ptBR.actions.refreshTheme}
                </span>
              </button>
            )}
          </div>

          {phase === 'booting' && (
            <section className="tomo-loading" aria-labelledby="loading-title">
              <h2 id="loading-title" className="tomo-card-title">
                {ptBR.app.loadingTitle}
              </h2>
              <p className="tomo-hero-lead">{ptBR.app.loadingDescription}</p>
              <progress className="tomo-progress" aria-label={ptBR.app.loadingTitle} />
            </section>
          )}

          {phase === 'error' && (
            <div className="tomo-alert" role="alert">
              <div className="tomo-alert-content">
                <AlertCircle className="tomo-alert-icon" size={20} aria-hidden="true" />
                <div>
                  <p className="tomo-alert-title">{ptBR.errorCard.title}</p>
                  <p className="tomo-alert-desc">{errorMessage}</p>
                </div>
              </div>
              <button type="button" className="tomo-button tomo-button--primary" onClick={onRetry}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>{ptBR.actions.retry}</span>
              </button>
            </div>
          )}

          {phase === 'ready' && bootstrap && (
            <div className="tomo-grid">
              <section className="tomo-card" aria-labelledby="section-runtime">
                <div className="tomo-card-header">
                  <h2 id="section-runtime" className="tomo-card-title">
                    <Laptop className="tomo-card-icon" size={18} aria-hidden="true" />
                    <span>{ptBR.sections.runtime}</span>
                  </h2>
                </div>
                <Separator.Root className="tomo-separator-horizontal" decorative />
                <dl className="tomo-dl">
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.mode}</dt>
                    <dd>
                      {bootstrap.runtime === 'web' ? ptBR.fields.modeWeb : ptBR.fields.modeDesktop}
                    </dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.version}</dt>
                    <dd className="tomo-mono">{bootstrap.build.version}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.platform}</dt>
                    <dd className="tomo-mono">{bootstrap.build.platform}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.commit}</dt>
                    <dd className="tomo-mono">{bootstrap.build.commit}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.connection.sseLabel}</dt>
                    <dd>
                      {connectionState === 'connected'
                        ? ptBR.connection.connected
                        : ptBR.connection.reconnecting}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="tomo-card" aria-labelledby="section-theme">
                <div className="tomo-card-header">
                  <h2 id="section-theme" className="tomo-card-title">
                    <Palette className="tomo-card-icon" size={18} aria-hidden="true" />
                    <span>{ptBR.sections.theme}</span>
                  </h2>
                </div>
                <Separator.Root className="tomo-separator-horizontal" decorative />
                <dl className="tomo-dl">
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.activeStyle}</dt>
                    <dd>{styleLabel(style)}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.activeColorScheme}</dt>
                    <dd>{ptBR.colorSchemes[colorScheme]}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.suggestedStyle}</dt>
                    <dd>{styleLabel(bootstrap.systemTheme.suggestedStyle)}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.systemColorScheme}</dt>
                    <dd>{ptBR.colorSchemes[bootstrap.systemTheme.colorScheme]}</dd>
                  </div>
                </dl>
                {paletteEntries.length > 0 ? (
                  <div>
                    <p className="tomo-hero-lead">{ptBR.fields.palette}</p>
                    <div className="tomo-palette-row">
                      {paletteEntries.map((entry) => (
                        <span key={entry.label} className="tomo-swatch">
                          <span
                            className="tomo-swatch-chip"
                            style={{ backgroundColor: entry.color }}
                            aria-hidden="true"
                          />
                          <span>{entry.label}</span>
                          <span className="tomo-mono">{entry.color}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="tomo-hero-lead">{ptBR.fields.noPalette}</p>
                )}
              </section>

              <section className="tomo-card tomo-card-wide" aria-labelledby="section-capabilities">
                <div className="tomo-card-header">
                  <h2 id="section-capabilities" className="tomo-card-title">
                    <ShieldCheck className="tomo-card-icon" size={18} aria-hidden="true" />
                    <span>{ptBR.sections.capabilities}</span>
                  </h2>
                </div>
                <Separator.Root className="tomo-separator-horizontal" decorative />
                <ul className="tomo-cap-list">
                  {capabilities.map((cap) => (
                    <li key={cap.label} className="tomo-cap-item">
                      <span className="tomo-cap-label">{cap.label}</span>
                      <span
                        className={`tomo-cap-state ${cap.enabled ? 'tomo-cap-state--enabled' : ''}`}
                      >
                        {cap.enabled ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                          <Minus size={14} aria-hidden="true" />
                        )}
                        <span>
                          {cap.enabled
                            ? ptBR.capabilities.available
                            : ptBR.capabilities.unavailable}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="tomo-card tomo-card-wide" aria-labelledby="section-paths">
                <div className="tomo-card-header">
                  <h2 id="section-paths" className="tomo-card-title">
                    <FolderOpen className="tomo-card-icon" size={18} aria-hidden="true" />
                    <span>{ptBR.sections.paths}</span>
                  </h2>
                </div>
                <Separator.Root className="tomo-separator-horizontal" decorative />
                <dl className="tomo-dl">
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.dataDir}</dt>
                    <dd className="tomo-mono">{bootstrap.paths.dataDir}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.cacheDir}</dt>
                    <dd className="tomo-mono">{bootstrap.paths.cacheDir}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.fields.logsDir}</dt>
                    <dd className="tomo-mono">{bootstrap.paths.logsDir}</dd>
                  </div>
                </dl>
              </section>
            </div>
          )}
        </main>

        <footer className="tomo-footer">
          <div className="tomo-footer-group">
            <span>{ptBR.footer.transport}</span>
          </div>
          <div className="tomo-footer-group">
            <span>{ptBR.footer.localFirst}</span>
            <span>{ptBR.footer.pathsNote}</span>
          </div>
        </footer>
      </div>
    </Tooltip.Provider>
  );
}
