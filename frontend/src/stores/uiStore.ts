import { create } from 'zustand';
import type {
  FolderSession,
  RightPanelTab,
  SettingsSection,
  SidebarPanel,
  ViewMode,
} from '../services/transport';
import { useSettingsStore } from './settingsStore';

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 272;

export const RIGHT_PANEL_MIN = 220;
export const RIGHT_PANEL_MAX = 420;
export const RIGHT_PANEL_DEFAULT = 300;

function defaultRightPanelVisible(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= 1100;
}

function clamp(v: number, minVal: number, maxVal: number): number {
  return Math.min(maxVal, Math.max(minVal, Math.round(v)));
}

let onPanelLayoutChange: (() => void) | null = null;

export function setPanelLayoutListener(listener: (() => void) | null): void {
  onPanelLayoutChange = listener;
}

export interface UIState {
  sidebarVisible: boolean;
  sidebarWidth: number;
  sidebarPanel: SidebarPanel;
  rightPanelVisible: boolean;
  rightPanelWidth: number;
  rightPanelTab: RightPanelTab;
  settingsOpen: boolean;
  settingsSection: SettingsSection;
  viewMode: ViewMode;
  folderPickerMode: 'folder' | 'file' | null;
  moveFileRel: string | null;
  trashTargetRels: string[] | null;
  toggleSidebar: () => void;
  setSidebarVisible: (visible: boolean) => void;
  setSidebarWidth: (width: number) => void;
  setSidebarPanel: (panel: SidebarPanel) => void;
  toggleRightPanel: () => void;
  setRightPanelVisible: (visible: boolean) => void;
  setRightPanelWidth: (width: number) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  openSettings: (section?: SettingsSection) => void;
  closeSettings: () => void;
  setSettingsSection: (section: SettingsSection) => void;
  setViewMode: (mode: ViewMode) => void;
  openFolderPicker: (mode: 'folder' | 'file') => void;
  closeFolderPicker: () => void;
  openMoveDialog: (relPath: string) => void;
  closeMoveDialog: () => void;
  openTrashConfirm: (relPaths: string[]) => void;
  closeTrashConfirm: () => void;
  hydrateFromFolderSession: (session: FolderSession | null) => void;
  reset: () => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  sidebarVisible: true,
  sidebarWidth: SIDEBAR_DEFAULT,
  sidebarPanel: 'files',
  rightPanelVisible: defaultRightPanelVisible(),
  rightPanelWidth: RIGHT_PANEL_DEFAULT,
  rightPanelTab: 'outline',
  settingsOpen: false,
  settingsSection: 'appearance',
  viewMode: 'edit',
  folderPickerMode: null,
  moveFileRel: null,
  trashTargetRels: null,

  toggleSidebar: () => {
    set((s) => ({ sidebarVisible: !s.sidebarVisible }));
    onPanelLayoutChange?.();
  },
  setSidebarVisible: (sidebarVisible) => {
    set({ sidebarVisible });
    onPanelLayoutChange?.();
  },
  setSidebarWidth: (width) => {
    set({ sidebarWidth: clamp(width, SIDEBAR_MIN, SIDEBAR_MAX) });
    onPanelLayoutChange?.();
  },
  setSidebarPanel: (sidebarPanel) => {
    set({ sidebarPanel, sidebarVisible: true });
    onPanelLayoutChange?.();
  },

  toggleRightPanel: () => {
    set((s) => ({ rightPanelVisible: !s.rightPanelVisible }));
    onPanelLayoutChange?.();
  },
  setRightPanelVisible: (rightPanelVisible) => {
    set({ rightPanelVisible });
    onPanelLayoutChange?.();
  },
  setRightPanelWidth: (width) => {
    set({ rightPanelWidth: clamp(width, RIGHT_PANEL_MIN, RIGHT_PANEL_MAX) });
    onPanelLayoutChange?.();
  },
  setRightPanelTab: (rightPanelTab) => {
    set({ rightPanelTab, rightPanelVisible: true });
    onPanelLayoutChange?.();
  },

  openSettings: (section) => {
    const remembered =
      section ?? useSettingsStore.getState().config.ui.lastSettingsSection ?? 'appearance';
    set({ settingsOpen: true, settingsSection: remembered });
    if (section && section !== useSettingsStore.getState().config.ui.lastSettingsSection) {
      void useSettingsStore.getState().updateConfig({ ui: { lastSettingsSection: section } });
    }
  },

  closeSettings: () => set({ settingsOpen: false }),

  setSettingsSection: (settingsSection) => {
    if (get().settingsSection === settingsSection) return;
    set({ settingsSection });
    void useSettingsStore.getState().updateConfig({ ui: { lastSettingsSection: settingsSection } });
  },

  setViewMode: (viewMode) => set({ viewMode }),

  openFolderPicker: (folderPickerMode) => set({ folderPickerMode }),
  closeFolderPicker: () => set({ folderPickerMode: null }),
  openMoveDialog: (moveFileRel) => set({ moveFileRel }),
  closeMoveDialog: () => set({ moveFileRel: null }),
  openTrashConfirm: (trashTargetRels) => set({ trashTargetRels }),
  closeTrashConfirm: () => set({ trashTargetRels: null }),

  hydrateFromFolderSession: (session) => {
    if (!session) {
      set({
        sidebarVisible: true,
        sidebarWidth: SIDEBAR_DEFAULT,
        sidebarPanel: 'files',
        rightPanelVisible: defaultRightPanelVisible(),
        rightPanelWidth: RIGHT_PANEL_DEFAULT,
        rightPanelTab: 'outline',
      });
      return;
    }
    const sbPanel: SidebarPanel =
      session.sidebar.panel === 'search' || session.sidebar.panel === 'tags'
        ? session.sidebar.panel
        : 'files';
    const rpTab: RightPanelTab = session.rightPanel.panel === 'backlinks' ? 'backlinks' : 'outline';
    set({
      sidebarVisible: session.sidebar.visible,
      sidebarWidth: clamp(session.sidebar.width || SIDEBAR_DEFAULT, SIDEBAR_MIN, SIDEBAR_MAX),
      sidebarPanel: sbPanel,
      rightPanelVisible: session.rightPanel.visible,
      rightPanelWidth: clamp(
        session.rightPanel.width || RIGHT_PANEL_DEFAULT,
        RIGHT_PANEL_MIN,
        RIGHT_PANEL_MAX,
      ),
      rightPanelTab: rpTab,
    });
  },

  reset: () =>
    set({
      sidebarVisible: true,
      sidebarWidth: SIDEBAR_DEFAULT,
      sidebarPanel: 'files',
      rightPanelVisible: defaultRightPanelVisible(),
      rightPanelWidth: RIGHT_PANEL_DEFAULT,
      rightPanelTab: 'outline',
      settingsOpen: false,
      settingsSection: 'appearance',
      viewMode: 'edit',
      folderPickerMode: null,
      moveFileRel: null,
      trashTargetRels: null,
    }),
}));
