import { Palette, ShieldCheck, ZoomIn } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import type { ViewMode } from '../services/transport';
import { useSettingsStore } from '../stores/settingsStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

const VIEW_MODES: { value: ViewMode; label: string }[] = [
  { value: 'edit', label: ptBR.statusbar.modeEdit },
  { value: 'read', label: ptBR.statusbar.modeRead },
  { value: 'split', label: ptBR.statusbar.modeSplit },
];

export function StatusBar() {
  const connectionState = useWorkspaceStore((s) => s.connectionState);
  const effective = useSettingsStore((s) => s.effective);
  const uiZoom = useSettingsStore((s) => s.config.appearance.uiZoom);
  const resetZoom = useSettingsStore((s) => s.resetZoom);

  const viewMode = useUIStore((s) => s.viewMode);
  const setViewMode = useUIStore((s) => s.setViewMode);
  const openSettings = useUIStore((s) => s.openSettings);

  const schemeLabel = effective.colorScheme === 'dark' ? ptBR.themes.dark : ptBR.themes.light;

  return (
    <footer
      className="tomo-statusbar"
      aria-label={ptBR.statusbar.ariaLabel}
      data-testid="statusbar"
    >
      <div className="tomo-status-group">
        <span
          className={`tomo-status-pill ${
            connectionState === 'connected' ? 'tomo-status-pill--ok' : 'tomo-status-pill--warn'
          }`}
          data-testid="statusbar-connection"
        >
          {connectionState === 'connected'
            ? ptBR.statusbar.statusIdle
            : ptBR.statusbar.statusOffline}
        </span>

        <span className="tomo-status-pill">
          <ShieldCheck size={13} aria-hidden="true" />
          <span>{ptBR.statusbar.localOnly}</span>
        </span>
      </div>

      <div className="tomo-status-group">
        <div
          className="tomo-mode-seg"
          role="group"
          aria-label={ptBR.statusbar.modeGroupLabel}
          data-testid="statusbar-mode-seg"
        >
          {VIEW_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className="tomo-mode-item"
              data-active={viewMode === m.value ? 'true' : undefined}
              aria-pressed={viewMode === m.value}
              onClick={() => setViewMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="tomo-status-btn"
          title={ptBR.statusbar.styleTooltip}
          data-testid="statusbar-theme-btn"
          onClick={() => openSettings('appearance')}
        >
          <Palette size={13} aria-hidden="true" />
          <span>
            {ptBR.styles[effective.style]} · {schemeLabel}
          </span>
        </button>

        <button
          type="button"
          className="tomo-status-btn tomo-mono"
          title={ptBR.statusbar.zoomReset}
          aria-label={`${ptBR.statusbar.zoomReset} (${uiZoom}%)`}
          data-testid="statusbar-zoom-btn"
          onClick={() => void resetZoom()}
        >
          <ZoomIn size={13} aria-hidden="true" />
          <span>{uiZoom}%</span>
        </button>
      </div>
    </footer>
  );
}
