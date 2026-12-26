import {
  AlertCircle,
  BookOpen,
  FileText,
  FolderOpen,
  Keyboard,
  LayoutGrid,
  Palette,
  Settings,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import type { ThemeMode, VisualStyle } from '../services/transport';
import { useSettingsStore } from '../stores/settingsStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

const STYLE_OPTIONS: VisualStyle[] = ['tomo', 'auto', 'fluent', 'gtk', 'qt'];
const THEME_OPTIONS: ThemeMode[] = ['light', 'dark', 'system'];

const QUICK_SHORTCUTS = [
  { keys: 'Ctrl+,', action: ptBR.titlebar.openSettings },
  { keys: 'Ctrl+\\', action: ptBR.menu.toggleSidebar },
  { keys: 'Ctrl+Shift+\\', action: ptBR.menu.toggleRightPanel },
  { keys: 'Ctrl+= / Ctrl+-', action: ptBR.settings.appearance.zoomLabel },
  { keys: 'Ctrl+0', action: ptBR.statusbar.zoomReset },
];

function extractBaseName(fullPath: string): string {
  const normalized = fullPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || fullPath;
}

export function WelcomeView() {
  const config = useSettingsStore((s) => s.config);
  const updateConfig = useSettingsStore((s) => s.updateConfig);
  const openSettings = useUIStore((s) => s.openSettings);
  const openFolderPicker = useUIStore((s) => s.openFolderPicker);
  const enterWorkspaceView = useWorkspaceStore((s) => s.enterWorkspaceView);
  const openFolderPath = useWorkspaceStore((s) => s.openFolderPath);
  const openSingleFile = useWorkspaceStore((s) => s.openSingleFile);
  const removeRecentItem = useWorkspaceStore((s) => s.removeRecentItem);
  const welcomeError = useWorkspaceStore((s) => s.welcomeError);
  const dismissWelcomeError = useWorkspaceStore((s) => s.dismissWelcomeError);

  const hasRecents = config.recent.folders.length > 0 || config.recent.files.length > 0;

  return (
    <section className="tomo-welcome" aria-labelledby="welcome-title" data-testid="welcome-view">
      <div className="tomo-welcome-hero">
        <div className="tomo-welcome-brand">
          <div className="tomo-welcome-logo" aria-hidden="true">
            <BookOpen size={28} />
          </div>
          <div>
            <h1 id="welcome-title" className="tomo-welcome-title">
              {ptBR.welcome.title}
            </h1>
            <p className="tomo-welcome-subtitle">{ptBR.welcome.subtitle}</p>
          </div>
        </div>
        <span className="tomo-badge">{ptBR.app.stageBadge}</span>
      </div>

      {welcomeError ? (
        <div
          className="tomo-banner tomo-banner--danger"
          role="alert"
          data-testid="welcome-error-banner"
        >
          <div className="tomo-banner-body">
            <AlertCircle size={16} aria-hidden="true" />
            <div className="tomo-banner-text">
              <strong>{ptBR.welcome.missingRecentTitle}</strong>
              <span>{welcomeError.message}</span>
            </div>
          </div>
          <div className="tomo-banner-actions">
            {welcomeError.path ? (
              <button
                type="button"
                className="tomo-button"
                data-testid="welcome-error-forget-btn"
                onClick={() => void removeRecentItem(welcomeError.isFolder, welcomeError.path)}
              >
                {ptBR.welcome.forgetMissing}
              </button>
            ) : null}
            <button
              type="button"
              className="tomo-icon-btn"
              aria-label={ptBR.welcome.dismissError}
              onClick={dismissWelcomeError}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="tomo-welcome-actions">
        <button
          type="button"
          className="tomo-button tomo-button--primary"
          data-testid="welcome-open-folder"
          onClick={() => openFolderPicker('folder')}
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span>{ptBR.welcome.openFolder}</span>
        </button>
        <button
          type="button"
          className="tomo-button"
          data-testid="welcome-open-file"
          onClick={() => openFolderPicker('file')}
        >
          <FileText size={16} aria-hidden="true" />
          <span>{ptBR.welcome.openFile}</span>
        </button>
        <button
          type="button"
          className="tomo-button"
          data-testid="welcome-preview-workspace"
          onClick={enterWorkspaceView}
        >
          <LayoutGrid size={16} aria-hidden="true" />
          <span>{ptBR.welcome.previewWorkspace}</span>
        </button>
        <button
          type="button"
          className="tomo-button"
          data-testid="welcome-open-settings"
          onClick={() => openSettings()}
        >
          <Settings size={16} aria-hidden="true" />
          <span>{ptBR.welcome.openSettings}</span>
        </button>
      </div>

      <div className="tomo-welcome-grid">
        <div className="tomo-card">
          <div className="tomo-card-header">
            <h2 className="tomo-card-title">
              <FolderOpen className="tomo-card-icon" size={16} aria-hidden="true" />
              <span>{ptBR.welcome.recentTitle}</span>
            </h2>
          </div>

          {!hasRecents ? (
            <p className="tomo-panel-empty-desc" data-testid="recent-empty">
              {ptBR.welcome.recentEmpty}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tomo-space-3)' }}>
              {config.recent.folders.length > 0 ? (
                <div>
                  <p
                    className="tomo-setting-hint"
                    style={{ margin: '0 0 var(--tomo-space-1)', fontWeight: 600 }}
                  >
                    {ptBR.welcome.recentFolders}
                  </p>
                  <ul className="tomo-recent-list">
                    {config.recent.folders.map((item) => (
                      <li key={item.path} className="tomo-recent-item">
                        <button
                          type="button"
                          className="tomo-recent-open-btn"
                          onClick={() => void openFolderPath(item.path, true)}
                        >
                          <span className="tomo-recent-name">{extractBaseName(item.path)}</span>
                          <span className="tomo-recent-path">{item.path}</span>
                        </button>
                        <button
                          type="button"
                          className="tomo-icon-btn"
                          aria-label={`${ptBR.welcome.forgetRecent}: ${item.path}`}
                          onClick={() => void removeRecentItem(true, item.path)}
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {config.recent.files.length > 0 ? (
                <div>
                  <p
                    className="tomo-setting-hint"
                    style={{ margin: '0 0 var(--tomo-space-1)', fontWeight: 600 }}
                  >
                    {ptBR.welcome.recentFiles}
                  </p>
                  <ul className="tomo-recent-list">
                    {config.recent.files.map((item) => (
                      <li key={item.path} className="tomo-recent-item">
                        <button
                          type="button"
                          className="tomo-recent-open-btn"
                          onClick={() => void openSingleFile(item.path, true)}
                        >
                          <span className="tomo-recent-name">{extractBaseName(item.path)}</span>
                          <span className="tomo-recent-path">{item.path}</span>
                        </button>
                        <button
                          type="button"
                          className="tomo-icon-btn"
                          aria-label={`${ptBR.welcome.forgetRecent}: ${item.path}`}
                          onClick={() => void removeRecentItem(false, item.path)}
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="tomo-card">
          <div className="tomo-card-header">
            <h2 className="tomo-card-title">
              <Keyboard className="tomo-card-icon" size={16} aria-hidden="true" />
              <span>{ptBR.welcome.shortcutsTitle}</span>
            </h2>
          </div>
          <ul className="tomo-shortcut-list">
            {QUICK_SHORTCUTS.map((sc) => (
              <li key={sc.keys} className="tomo-shortcut-row">
                <span>{sc.action}</span>
                <kbd className="tomo-kbd">{sc.keys}</kbd>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="tomo-card">
        <div className="tomo-card-header">
          <h2 className="tomo-card-title">
            <Palette className="tomo-card-icon" size={16} aria-hidden="true" />
            <span>{ptBR.welcome.quickStyleTitle}</span>
          </h2>
          <div
            className="tomo-segmented"
            role="group"
            aria-label={ptBR.settings.appearance.themeLabel}
          >
            {THEME_OPTIONS.map((mode) => (
              <button
                key={mode}
                type="button"
                className="tomo-segmented-btn"
                aria-pressed={config.appearance.theme === mode}
                data-testid={`quick-theme-${mode}`}
                onClick={() => void updateConfig({ appearance: { theme: mode } })}
              >
                {ptBR.themes[mode]}
              </button>
            ))}
          </div>
        </div>
        <p className="tomo-panel-empty-desc">{ptBR.welcome.quickStyleHint}</p>
        <div
          className="tomo-style-pills"
          role="group"
          aria-label={ptBR.settings.appearance.styleLabel}
        >
          {STYLE_OPTIONS.map((style) => (
            <button
              key={style}
              type="button"
              className="tomo-style-pill"
              aria-pressed={config.appearance.style === style}
              data-testid={`quick-style-${style}`}
              onClick={() => void updateConfig({ appearance: { style } })}
            >
              {ptBR.styles[style]}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
