import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  FilePlus,
  FileText,
  FolderOpen,
  Home,
  LayoutGrid,
  Minus,
  PanelLeft,
  PanelRight,
  RefreshCw,
  ScrollText,
  Settings,
  Square,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import { useToastsStore } from '../stores/toastsStore';
import { useTreeStore } from '../stores/treeStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

function IconTooltipButton({
  label,
  onClick,
  pressed,
  disabled,
  testId,
  children,
}: {
  label: string;
  onClick?: () => void;
  pressed?: boolean;
  disabled?: boolean;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="tomo-icon-btn"
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          data-testid={testId}
          onClick={onClick}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tomo-tooltip" sideOffset={6}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function TitleBar() {
  const phase = useWorkspaceStore((s) => s.phase);
  const mode = useWorkspaceStore((s) => s.mode);
  const activeRootKey = useWorkspaceStore((s) => s.activeRootKey);
  const workspaceName = useWorkspaceStore((s) => s.workspaceName);
  const connectionState = useWorkspaceStore((s) => s.connectionState);
  const bootstrap = useWorkspaceStore((s) => s.bootstrap);
  const isRefreshingTheme = useWorkspaceStore((s) => s.isRefreshingTheme);
  const refreshSystemTheme = useWorkspaceStore((s) => s.refreshSystemTheme);
  const enterWorkspaceView = useWorkspaceStore((s) => s.enterWorkspaceView);
  const returnToWelcome = useWorkspaceStore((s) => s.returnToWelcome);
  const closeWorkspace = useWorkspaceStore((s) => s.closeWorkspace);

  const activeFileRel = useTreeStore((s) => s.activeFileRel);
  const createNote = useTreeStore((s) => s.createNote);

  const sidebarVisible = useUIStore((s) => s.sidebarVisible);
  const rightPanelVisible = useUIStore((s) => s.rightPanelVisible);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const toggleRightPanel = useUIStore((s) => s.toggleRightPanel);
  const openSettings = useUIStore((s) => s.openSettings);
  const openFolderPicker = useUIStore((s) => s.openFolderPicker);

  const addToast = useToastsStore((s) => s.addToast);

  const showWindowControls = bootstrap?.capabilities.windowControls === true;

  const handleOpenDataDir = async () => {
    const res = await api.openAppDataFolder();
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
      return;
    }
    addToast({ variant: 'info', message: ptBR.toasts.folderOpened });
  };

  const handleOpenLogsDir = async () => {
    const res = await api.openLogsFolder();
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
      return;
    }
    addToast({ variant: 'info', message: ptBR.toasts.folderOpened });
  };

  const handleNewNote = () => {
    if (!activeRootKey) {
      addToast({ variant: 'info', message: ptBR.titlebar.newNoteUnavailable });
      return;
    }
    void createNote('');
  };

  const tabHint =
    activeRootKey && activeFileRel
      ? activeFileRel
      : activeRootKey && workspaceName
        ? workspaceName
        : mode === 'single'
          ? ptBR.singleFile.badge
          : ptBR.titlebar.emptyTabsHint;

  return (
    <header className="tomo-titlebar" data-testid="titlebar">
      <div className="tomo-titlebar-left">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="tomo-brand-trigger"
              aria-label={ptBR.app.menuLabel}
              data-testid="app-menu-trigger"
            >
              <span className="tomo-brand-mark" aria-hidden="true">
                <BookOpen size={14} />
              </span>
              <span>{ptBR.app.name}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="tomo-menu-content"
              align="start"
              sideOffset={6}
              data-testid="app-menu-content"
            >
              <DropdownMenu.Item
                className="tomo-menu-item"
                data-testid="menu-open-folder"
                onSelect={() => openFolderPicker('folder')}
              >
                <span className="tomo-menu-item-label">
                  <FolderOpen size={15} aria-hidden="true" />
                  <span>{ptBR.menu.openFolder}</span>
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="tomo-menu-item"
                data-testid="menu-open-file"
                onSelect={() => openFolderPicker('file')}
              >
                <span className="tomo-menu-item-label">
                  <FileText size={15} aria-hidden="true" />
                  <span>{ptBR.menu.openFile}</span>
                </span>
              </DropdownMenu.Item>
              {activeRootKey ? (
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  data-testid="menu-close-folder"
                  onSelect={() => void closeWorkspace()}
                >
                  <span className="tomo-menu-item-label">
                    <X size={15} aria-hidden="true" />
                    <span>{ptBR.menu.closeFolder}</span>
                  </span>
                </DropdownMenu.Item>
              ) : null}
              <DropdownMenu.Separator className="tomo-menu-sep" />
              {phase === 'workspace' ? (
                <DropdownMenu.Item className="tomo-menu-item" onSelect={returnToWelcome}>
                  <span className="tomo-menu-item-label">
                    <Home size={15} aria-hidden="true" />
                    <span>{ptBR.menu.backToWelcome}</span>
                  </span>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item className="tomo-menu-item" onSelect={enterWorkspaceView}>
                  <span className="tomo-menu-item-label">
                    <LayoutGrid size={15} aria-hidden="true" />
                    <span>{ptBR.menu.previewWorkspace}</span>
                  </span>
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Item className="tomo-menu-item" onSelect={toggleSidebar}>
                <span className="tomo-menu-item-label">
                  <PanelLeft size={15} aria-hidden="true" />
                  <span>{ptBR.menu.toggleSidebar}</span>
                </span>
                <span className="tomo-kbd">Ctrl+\</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item className="tomo-menu-item" onSelect={toggleRightPanel}>
                <span className="tomo-menu-item-label">
                  <PanelRight size={15} aria-hidden="true" />
                  <span>{ptBR.menu.toggleRightPanel}</span>
                </span>
                <span className="tomo-kbd">Ctrl+Shift+\</span>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="tomo-menu-sep" />
              <DropdownMenu.Item
                className="tomo-menu-item"
                disabled={isRefreshingTheme}
                onSelect={() => {
                  void refreshSystemTheme();
                }}
              >
                <span className="tomo-menu-item-label">
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>{ptBR.menu.refreshTheme}</span>
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="tomo-menu-item"
                onSelect={() => void handleOpenDataDir()}
              >
                <span className="tomo-menu-item-label">
                  <FolderOpen size={15} aria-hidden="true" />
                  <span>{ptBR.menu.openDataDir}</span>
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="tomo-menu-item"
                onSelect={() => void handleOpenLogsDir()}
              >
                <span className="tomo-menu-item-label">
                  <ScrollText size={15} aria-hidden="true" />
                  <span>{ptBR.menu.openLogsDir}</span>
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="tomo-menu-sep" />
              <DropdownMenu.Item className="tomo-menu-item" onSelect={() => openSettings()}>
                <span className="tomo-menu-item-label">
                  <Settings size={15} aria-hidden="true" />
                  <span>{ptBR.menu.settings}</span>
                </span>
                <span className="tomo-kbd">Ctrl+,</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        <IconTooltipButton label={ptBR.titlebar.back} disabled testId="nav-back">
          <ArrowLeft size={16} aria-hidden="true" />
        </IconTooltipButton>
        <IconTooltipButton label={ptBR.titlebar.forward} disabled testId="nav-forward">
          <ArrowRight size={16} aria-hidden="true" />
        </IconTooltipButton>
        <IconTooltipButton
          label={ptBR.titlebar.toggleSidebar}
          pressed={sidebarVisible}
          testId="toggle-sidebar-btn"
          onClick={toggleSidebar}
        >
          <PanelLeft size={16} aria-hidden="true" />
        </IconTooltipButton>
      </div>

      <div
        className="tomo-tabstrip-slot"
        aria-label={ptBR.titlebar.tabsAriaLabel}
        data-testid="tabstrip-slot"
      >
        <span className="tomo-tabstrip-hint">{tabHint}</span>
        <IconTooltipButton
          label={ptBR.titlebar.newNote}
          testId="new-note-btn"
          onClick={handleNewNote}
        >
          <FilePlus size={15} aria-hidden="true" />
        </IconTooltipButton>
      </div>

      <div className="tomo-titlebar-right">
        <span
          className={`tomo-badge ${
            connectionState === 'connected' ? 'tomo-badge--connected' : 'tomo-badge--reconnecting'
          }`}
          role="status"
          aria-live="polite"
          data-testid="connection-badge"
        >
          {connectionState === 'connected' ? (
            <Wifi size={12} aria-hidden="true" />
          ) : (
            <WifiOff size={12} aria-hidden="true" />
          )}
          <span>
            {connectionState === 'connected'
              ? ptBR.connection.connected
              : ptBR.connection.reconnecting}
          </span>
        </span>

        <IconTooltipButton
          label={ptBR.titlebar.toggleRightPanel}
          pressed={rightPanelVisible}
          testId="toggle-right-panel-btn"
          onClick={toggleRightPanel}
        >
          <PanelRight size={16} aria-hidden="true" />
        </IconTooltipButton>

        <IconTooltipButton
          label={ptBR.titlebar.openSettings}
          testId="open-settings-btn"
          onClick={() => openSettings()}
        >
          <Settings size={16} aria-hidden="true" />
        </IconTooltipButton>

        {showWindowControls ? (
          <div className="tomo-window-controls" data-testid="window-controls">
            <button
              type="button"
              className="tomo-window-btn"
              aria-label={ptBR.titlebar.windowMinimize}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tomo-window-btn"
              aria-label={ptBR.titlebar.windowMaximize}
            >
              <Square size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tomo-window-btn"
              aria-label={ptBR.titlebar.windowClose}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
