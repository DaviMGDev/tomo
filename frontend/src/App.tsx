import { useEffect } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AlertCircle, RefreshCw, WifiOff } from 'lucide-react';
import { ConfirmTrashDialog } from './components/ConfirmTrashDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FolderPickerDialog } from './components/FolderPickerDialog';
import { MoveFileDialog } from './components/MoveFileDialog';
import { ResizeHandle } from './components/ResizeHandle';
import { RightPanel } from './components/RightPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { TitleBar } from './components/TitleBar';
import { Toasts } from './components/Toasts';
import { WelcomeView } from './components/WelcomeView';
import { WorkspaceCenterView } from './components/WorkspaceCenterView';
import { ptBR } from './i18n/pt-BR';
import { useSettingsStore } from './stores/settingsStore';
import { useTreeStore } from './stores/treeStore';
import {
  RIGHT_PANEL_DEFAULT,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  SIDEBAR_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  setPanelLayoutListener,
  useUIStore,
} from './stores/uiStore';
import { useWorkspaceStore } from './stores/workspaceStore';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function App() {
  const phase = useWorkspaceStore((s) => s.phase);
  const mode = useWorkspaceStore((s) => s.mode);
  const connectionState = useWorkspaceStore((s) => s.connectionState);
  const errorMessage = useWorkspaceStore((s) => s.errorMessage);
  const startBootstrap = useWorkspaceStore((s) => s.startBootstrap);

  const sidebarVisible = useUIStore((s) => s.sidebarVisible);
  const sidebarWidth = useUIStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUIStore((s) => s.setSidebarWidth);
  const rightPanelVisible = useUIStore((s) => s.rightPanelVisible);
  const rightPanelWidth = useUIStore((s) => s.rightPanelWidth);
  const setRightPanelWidth = useUIStore((s) => s.setRightPanelWidth);

  useEffect(() => {
    setPanelLayoutListener(() => useWorkspaceStore.getState().scheduleSessionSave());
    const flush = () => {
      void useWorkspaceStore.getState().flushSessionSave();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    void startBootstrap();
    return () => {
      setPanelLayoutListener(null);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [startBootstrap]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;

      const key = ev.key;
      if (key === ',') {
        ev.preventDefault();
        useUIStore.getState().openSettings();
        return;
      }

      if ((key === 'n' || key === 'N') && !ev.shiftKey) {
        const rootKey = useWorkspaceStore.getState().activeRootKey;
        if (rootKey) {
          ev.preventDefault();
          void useTreeStore.getState().createNote('');
          return;
        }
      }

      if (key === '\\' || key === '|') {
        if (isEditableTarget(ev.target)) return;
        ev.preventDefault();
        if (ev.shiftKey || key === '|') {
          useUIStore.getState().toggleRightPanel();
        } else {
          useUIStore.getState().toggleSidebar();
        }
        return;
      }

      if (key === '=' || key === '+') {
        ev.preventDefault();
        void useSettingsStore.getState().stepZoom(10);
      } else if (key === '-') {
        ev.preventDefault();
        void useSettingsStore.getState().stepZoom(-10);
      } else if (key === '0') {
        ev.preventDefault();
        void useSettingsStore.getState().resetZoom();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showPanels = phase === 'workspace' && mode !== 'single';
  const showOfflineBanner =
    (phase === 'welcome' || phase === 'workspace') && connectionState === 'reconnecting';

  return (
    <Tooltip.Provider delayDuration={300}>
      <a href="#main-content" className="visually-hidden skip-link">
        {ptBR.app.skipToContent}
      </a>

      <div className="tomo-app" data-phase={phase}>
        <TitleBar />

        <div className="tomo-workbench">
          {showPanels && sidebarVisible ? (
            <>
              <Sidebar />
              <ResizeHandle
                label={ptBR.sidebar.resizeLabel}
                side="left"
                value={sidebarWidth}
                min={SIDEBAR_MIN}
                max={SIDEBAR_MAX}
                defaultValue={SIDEBAR_DEFAULT}
                onChange={setSidebarWidth}
              />
            </>
          ) : null}

          <main id="main-content" className="tomo-center" tabIndex={-1}>
            {showOfflineBanner ? (
              <div
                className="tomo-alert"
                role="status"
                style={{
                  margin: 'var(--tomo-space-3) var(--tomo-space-4) 0',
                  borderColor: 'var(--tomo-warning)',
                  backgroundColor: 'var(--tomo-warning-soft)',
                }}
                data-testid="offline-banner"
              >
                <div className="tomo-alert-content">
                  <WifiOff
                    size={16}
                    aria-hidden="true"
                    style={{ color: 'var(--tomo-warning)', marginTop: '2px' }}
                  />
                  <p className="tomo-alert-title" style={{ margin: 0 }}>
                    {ptBR.connection.lostBanner}
                  </p>
                </div>
                <button type="button" className="tomo-button" onClick={() => void startBootstrap()}>
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{ptBR.connection.retryNow}</span>
                </button>
              </div>
            ) : null}

            <ErrorBoundary label={ptBR.app.name}>
              {phase === 'booting' ? (
                <div className="tomo-welcome">
                  <section className="tomo-loading" aria-busy="true">
                    <h1 className="tomo-card-title">{ptBR.app.loadingTitle}</h1>
                    <p className="tomo-panel-empty-desc">{ptBR.app.loadingDescription}</p>
                    <progress className="tomo-progress" aria-label={ptBR.app.loadingTitle} />
                  </section>
                </div>
              ) : null}

              {phase === 'error' ? (
                <div className="tomo-welcome">
                  <section className="tomo-alert" role="alert" data-testid="bootstrap-error">
                    <div className="tomo-alert-content">
                      <AlertCircle className="tomo-alert-icon" size={20} aria-hidden="true" />
                      <div>
                        <h1 className="tomo-alert-title">{ptBR.errorCard.title}</h1>
                        <p className="tomo-alert-desc">{errorMessage ?? ptBR.errors.UNKNOWN}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="tomo-button tomo-button--primary"
                      onClick={() => void startBootstrap()}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>{ptBR.errorCard.retry}</span>
                    </button>
                  </section>
                </div>
              ) : null}

              {phase === 'welcome' ? <WelcomeView /> : null}
              {phase === 'workspace' ? <WorkspaceCenterView /> : null}
            </ErrorBoundary>
          </main>

          {showPanels && rightPanelVisible ? (
            <>
              <ResizeHandle
                label={ptBR.rightPanel.resizeLabel}
                side="right"
                value={rightPanelWidth}
                min={RIGHT_PANEL_MIN}
                max={RIGHT_PANEL_MAX}
                defaultValue={RIGHT_PANEL_DEFAULT}
                onChange={setRightPanelWidth}
              />
              <RightPanel />
            </>
          ) : null}
        </div>

        <StatusBar />
      </div>

      <SettingsDialog />
      <FolderPickerDialog />
      <MoveFileDialog />
      <ConfirmTrashDialog />
      <Toasts />
    </Tooltip.Provider>
  );
}
