import { create } from 'zustand';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import {
  initBackendEvents,
  onBackendEvent,
  onConnectionStateChange,
  resetBackendEvents,
} from '../services/events';
import type {
  BootstrapPayload,
  ConnectionState,
  FolderSession,
  Sessions,
  SystemTheme,
} from '../services/transport';
import { DEFAULT_CONFIG, useSettingsStore } from './settingsStore';
import { useToastsStore } from './toastsStore';
import { useUIStore } from './uiStore';

export type WorkspacePhase = 'booting' | 'welcome' | 'workspace' | 'error';

const SESSION_SAVE_DEBOUNCE_MS = 500;

export interface WorkspaceState {
  phase: WorkspacePhase;
  connectionState: ConnectionState;
  bootstrap: BootstrapPayload | null;
  sessions: Sessions | null;
  activeRootKey: string | null;
  errorMessage: string | null;
  isRefreshingTheme: boolean;
  startBootstrap: () => Promise<void>;
  refreshSystemTheme: () => Promise<void>;
  enterWorkspaceView: () => void;
  returnToWelcome: () => void;
  removeRecentItem: (isFolder: boolean, targetPath: string) => Promise<void>;
  scheduleSessionSave: () => void;
  flushSessionSave: () => Promise<void>;
  reset: () => void;
}

let eventsInitialized = false;
let cleanupThemeListener: (() => void) | null = null;
let cleanupStateListener: (() => void) | null = null;
let bootstrapSeq = 0;
let themeSeq = 0;
let sessionSaveTimer: ReturnType<typeof setTimeout> | null = null;
let sessionDirty = false;
let sessionSaveSeq = 0;

function clearSessionTimer(): void {
  if (sessionSaveTimer !== null) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
}

function normalizeColorScheme(raw: unknown): 'light' | 'dark' {
  return raw === 'dark' ? 'dark' : 'light';
}

function buildUpdatedSessions(base: Sessions, rootKey: string): Sessions {
  const ui = useUIStore.getState();
  const prevFolder: FolderSession = base.folders[rootKey] ?? {
    displayPath: rootKey,
    lastOpenedAt: Date.now(),
    tabs: [],
    activeTab: 0,
    expandedDirs: [],
    sidebar: { visible: true, width: 272, panel: 'files' },
    rightPanel: { visible: true, width: 300, panel: 'outline' },
    splitRatio: 0.5,
    history: [],
    closedStack: [],
  };

  return {
    ...base,
    folders: {
      ...base.folders,
      [rootKey]: {
        ...prevFolder,
        lastOpenedAt: Date.now(),
        sidebar: {
          visible: ui.sidebarVisible,
          width: ui.sidebarWidth,
          panel: ui.sidebarPanel,
        },
        rightPanel: {
          visible: ui.rightPanelVisible,
          width: ui.rightPanelWidth,
          panel: ui.rightPanelTab,
        },
      },
    },
  };
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  phase: 'booting',
  connectionState: 'reconnecting',
  bootstrap: null,
  sessions: null,
  activeRootKey: null,
  errorMessage: null,
  isRefreshingTheme: false,

  startBootstrap: async () => {
    const reqId = ++bootstrapSeq;
    set({ phase: 'booting', errorMessage: null });

    if (!eventsInitialized) {
      eventsInitialized = true;
      cleanupStateListener = onConnectionStateChange((connectionState) => {
        set({ connectionState });
      });
      cleanupThemeListener = onBackendEvent<SystemTheme>('app:systemThemeChanged', (event) => {
        const current = get().bootstrap;
        if (!current || !event.payload) return;
        const nextTheme: SystemTheme = {
          ...event.payload,
          colorScheme: normalizeColorScheme(event.payload.colorScheme),
        };
        set({
          bootstrap: {
            ...current,
            systemTheme: nextTheme,
          },
        });
        useSettingsStore.getState().setSystemTheme(nextTheme);
      });
      initBackendEvents();
    }

    const res = await api.bootstrap();
    if (reqId !== bootstrapSeq) {
      return;
    }
    if (!res.ok) {
      set({
        phase: 'error',
        errorMessage: formatServiceError(res.error),
      });
      return;
    }

    const nextTheme: SystemTheme = {
      ...res.value.systemTheme,
      colorScheme: normalizeColorScheme(res.value.systemTheme?.colorScheme),
    };
    const nextConfig = res.value.config ?? DEFAULT_CONFIG;
    const nextSessions = res.value.sessions ?? null;

    useSettingsStore.getState().hydrate(nextConfig, nextTheme);
    useUIStore.setState({ settingsSection: nextConfig.ui.lastSettingsSection ?? 'appearance' });

    set({
      phase: 'welcome',
      bootstrap: {
        ...res.value,
        systemTheme: nextTheme,
        config: nextConfig,
      },
      sessions: nextSessions,
      errorMessage: null,
    });

    await api.ready();
  },

  refreshSystemTheme: async () => {
    if (!get().bootstrap) return;
    const reqId = ++themeSeq;
    set({ isRefreshingTheme: true });
    try {
      const res = await api.getSystemTheme();
      if (reqId !== themeSeq) {
        return;
      }
      const latest = get().bootstrap;
      if (!latest) return;
      if (!res.ok) {
        useToastsStore.getState().addToast({
          variant: 'danger',
          message: formatServiceError(res.error),
        });
        return;
      }
      const nextTheme: SystemTheme = {
        ...res.value,
        colorScheme: normalizeColorScheme(res.value.colorScheme),
      };
      set({
        bootstrap: {
          ...latest,
          systemTheme: nextTheme,
        },
      });
      useSettingsStore.getState().setSystemTheme(nextTheme);
      useToastsStore.getState().addToast({
        variant: 'info',
        message: ptBR.toasts.themeRefreshed,
      });
    } finally {
      if (reqId === themeSeq) {
        set({ isRefreshingTheme: false });
      }
    }
  },

  enterWorkspaceView: () => set({ phase: 'workspace' }),
  returnToWelcome: () => set({ phase: 'welcome' }),

  removeRecentItem: async (isFolder, targetPath) => {
    const recent = useSettingsStore.getState().config.recent;
    const nextRecent = isFolder
      ? {
          folders: recent.folders.filter((item) => item.path !== targetPath),
          files: recent.files,
        }
      : {
          folders: recent.folders,
          files: recent.files.filter((item) => item.path !== targetPath),
        };
    const ok = await useSettingsStore.getState().updateConfig({ recent: nextRecent });
    if (ok) {
      useToastsStore.getState().addToast({
        variant: 'info',
        message: ptBR.toasts.recentRemoved,
      });
    }
  },

  scheduleSessionSave: () => {
    const { activeRootKey, sessions } = get();
    if (!activeRootKey || !sessions) {
      return;
    }
    sessionDirty = true;
    clearSessionTimer();
    sessionSaveTimer = setTimeout(() => {
      sessionSaveTimer = null;
      void get().flushSessionSave();
    }, SESSION_SAVE_DEBOUNCE_MS);
  },

  flushSessionSave: async () => {
    clearSessionTimer();
    const { activeRootKey, sessions } = get();
    if (!sessionDirty || !activeRootKey || !sessions) {
      return;
    }
    sessionDirty = false;
    const reqId = ++sessionSaveSeq;
    const next = buildUpdatedSessions(sessions, activeRootKey);
    set({ sessions: next });
    const res = await api.saveSessions(next);
    if (reqId !== sessionSaveSeq) {
      return;
    }
    if (!res.ok) {
      sessionDirty = true;
      return;
    }
    set({ sessions: res.value });
  },

  reset: () => {
    bootstrapSeq += 1;
    themeSeq += 1;
    sessionSaveSeq += 1;
    clearSessionTimer();
    sessionDirty = false;
    cleanupThemeListener?.();
    cleanupThemeListener = null;
    cleanupStateListener?.();
    cleanupStateListener = null;
    resetBackendEvents();
    eventsInitialized = false;
    useSettingsStore.getState().reset();
    useUIStore.getState().reset();
    useToastsStore.getState().clearAll();
    set({
      phase: 'booting',
      connectionState: 'reconnecting',
      bootstrap: null,
      sessions: null,
      activeRootKey: null,
      errorMessage: null,
      isRefreshingTheme: false,
    });
  },
}));
