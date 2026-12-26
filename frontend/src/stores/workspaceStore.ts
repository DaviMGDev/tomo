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
  FSChangeBatch,
  FolderSession,
  OpenMode,
  OpenPlan,
  Sessions,
  SystemTheme,
} from '../services/transport';
import { DEFAULT_CONFIG, useSettingsStore } from './settingsStore';
import { useToastsStore } from './toastsStore';
import { setTreeLayoutListener, useTreeStore } from './treeStore';
import { useUIStore } from './uiStore';

export type WorkspacePhase = 'booting' | 'welcome' | 'workspace' | 'error';

export interface WelcomeError {
  path: string;
  message: string;
  isFolder: boolean;
}

const SESSION_SAVE_DEBOUNCE_MS = 500;

export interface WorkspaceState {
  phase: WorkspacePhase;
  connectionState: ConnectionState;
  bootstrap: BootstrapPayload | null;
  sessions: Sessions | null;
  mode: OpenMode | null;
  activeRootKey: string | null;
  rootAbs: string | null;
  workspaceName: string | null;
  generation: number;
  watcherWarning: string | null;
  workspaceBanner: string | null;
  singleFiles: string[];
  activeSingleFile: string | null;
  welcomeError: WelcomeError | null;
  errorMessage: string | null;
  isRefreshingTheme: boolean;
  startBootstrap: () => Promise<void>;
  refreshSystemTheme: () => Promise<void>;
  enterWorkspaceView: () => void;
  returnToWelcome: () => void;
  openPaths: (
    paths: string[],
    fromRecent?: { path: string; isFolder: boolean },
  ) => Promise<boolean>;
  openFolderPath: (absPath: string, fromRecent?: boolean) => Promise<boolean>;
  openSingleFile: (absPath: string, fromRecent?: boolean) => Promise<boolean>;
  openParentOfSingleFile: (absFilePath: string) => Promise<boolean>;
  applyOpenPlan: (plan: OpenPlan) => Promise<boolean>;
  setActiveSingleFile: (absPath: string | null) => void;
  closeWorkspace: () => Promise<void>;
  dismissBanner: () => void;
  dismissWelcomeError: () => void;
  removeRecentItem: (isFolder: boolean, targetPath: string) => Promise<void>;
  scheduleSessionSave: () => void;
  flushSessionSave: () => Promise<void>;
  reset: () => void;
}

let eventsInitialized = false;
let cleanupThemeListener: (() => void) | null = null;
let cleanupStateListener: (() => void) | null = null;
let cleanupFSListener: (() => void) | null = null;
let bootstrapSeq = 0;
let openSeq = 0;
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

function dirnameOf(absPath: string): string {
  const normalized = absPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = normalized.lastIndexOf('/');
  if (idx <= 0) {
    return normalized.startsWith('/') ? '/' : normalized;
  }
  return normalized.slice(0, idx);
}

function relFromRoot(rootAbs: string, fileAbs: string): string | null {
  const r = rootAbs.replace(/\\/g, '/').replace(/\/+$/, '');
  const f = fileAbs.replace(/\\/g, '/');
  if (f.startsWith(`${r}/`)) {
    return f.slice(r.length + 1);
  }
  // Windows drive-letter casing tolerance (C:/ vs c:/).
  if (f.toLowerCase().startsWith(`${r.toLowerCase()}/`)) {
    return f.slice(r.length + 1);
  }
  return null;
}

function buildUpdatedSessions(base: Sessions, rootKey: string, rootAbs: string | null): Sessions {
  const ui = useUIStore.getState();
  const tree = useTreeStore.getState();
  const prevFolder: FolderSession = base.folders[rootKey] ?? {
    displayPath: rootAbs || rootKey,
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
        displayPath: rootAbs || prevFolder.displayPath,
        lastOpenedAt: Date.now(),
        expandedDirs: tree.rootKey === rootKey ? tree.expandedDirs : prevFolder.expandedDirs,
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
  mode: null,
  activeRootKey: null,
  rootAbs: null,
  workspaceName: null,
  generation: 0,
  watcherWarning: null,
  workspaceBanner: null,
  singleFiles: [],
  activeSingleFile: null,
  welcomeError: null,
  errorMessage: null,
  isRefreshingTheme: false,

  startBootstrap: async () => {
    const reqId = ++bootstrapSeq;
    set({ phase: 'booting', errorMessage: null });

    if (!eventsInitialized) {
      eventsInitialized = true;
      setTreeLayoutListener(() => get().scheduleSessionSave());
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
      cleanupFSListener = onBackendEvent<FSChangeBatch>('fs:changed', (event) => {
        if (!event.payload) return;
        const state = get();
        if (event.payload.generation !== state.generation) return;
        if (event.payload.warning) {
          set({ watcherWarning: event.payload.warning });
        }
        void useTreeStore.getState().handleFSBatch(event.payload);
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
    if (reqId !== bootstrapSeq) return;

    const pending = res.value.pendingOpens ?? [];
    if (pending.length > 0 && pending[0]) {
      await get().applyOpenPlan(pending[0]);
      return;
    }

    // Tolerant restore of the most recently opened folder when configured (US-22).
    if (nextConfig.files.restoreSession && nextConfig.recent.folders.length > 0) {
      const mostRecent = [...nextConfig.recent.folders].sort((a, b) => b.openedAt - a.openedAt)[0];
      if (mostRecent?.path) {
        await get().openFolderPath(mostRecent.path, true);
      }
    }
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

  openPaths: async (paths, fromRecent) => {
    const planRes = await api.planOpen(paths);
    if (!planRes.ok) {
      const msg = formatServiceError(planRes.error);
      if (fromRecent) {
        set({
          welcomeError: { path: fromRecent.path, message: msg, isFolder: fromRecent.isFolder },
        });
      } else {
        useToastsStore.getState().addToast({ variant: 'danger', message: msg });
      }
      return false;
    }
    const ok = await get().applyOpenPlan(planRes.value);
    if (!ok && fromRecent && !get().welcomeError) {
      set({
        welcomeError: {
          path: fromRecent.path,
          message: planRes.value.warnings[0] ?? ptBR.errors.NOT_FOUND,
          isFolder: fromRecent.isFolder,
        },
      });
    }
    return ok;
  },

  openFolderPath: async (absPath, fromRecent = false) => {
    return get().openPaths([absPath], fromRecent ? { path: absPath, isFolder: true } : undefined);
  },

  openSingleFile: async (absPath, fromRecent = false) => {
    return get().openPaths([absPath], fromRecent ? { path: absPath, isFolder: false } : undefined);
  },

  openParentOfSingleFile: async (absFilePath) => {
    const reqId = ++openSeq;
    const parent = dirnameOf(absFilePath);
    const res = await api.openWorkspace(parent, 'folder');
    if (reqId !== openSeq) return false;
    if (!res.ok) {
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return false;
    }
    const info = res.value;
    const savedSession = get().sessions?.folders[info.rootKey] ?? null;
    useUIStore.getState().hydrateFromFolderSession(savedSession);
    set({
      phase: 'workspace',
      mode: 'folder',
      activeRootKey: info.rootKey,
      rootAbs: info.rootAbs,
      workspaceName: info.name,
      generation: info.generation,
      watcherWarning: info.watcherWarning ?? null,
      workspaceBanner: null,
      singleFiles: [],
      activeSingleFile: null,
      welcomeError: null,
    });
    const cfgRes = await api.getConfig();
    if (reqId !== openSeq) return false;
    if (cfgRes.ok) {
      useSettingsStore.getState().hydrate(cfgRes.value, useSettingsStore.getState().systemTheme);
    }
    await useTreeStore
      .getState()
      .initRoot(info.rootKey, info.generation, savedSession?.expandedDirs);
    if (reqId !== openSeq) return false;
    const rel = relFromRoot(info.rootAbs, absFilePath);
    if (rel) {
      useTreeStore.getState().setActiveFileRel(rel);
    }
    return true;
  },

  applyOpenPlan: async (plan) => {
    const reqId = ++openSeq;
    const banner = plan.warnings.length > 0 ? plan.warnings.join(' ') : null;
    const group = plan.winner >= 0 ? plan.groups[plan.winner] : undefined;
    if (!group) {
      if (banner) {
        set({
          welcomeError: { path: plan.ignored[0]?.path ?? '', message: banner, isFolder: true },
        });
      }
      return false;
    }
    const openRes = await api.openWorkspace(
      group.mode === 'folder' ? group.rootAbs : '',
      group.mode,
    );
    if (reqId !== openSeq) return false;
    if (!openRes.ok) {
      const msg = formatServiceError(openRes.error);
      set({
        welcomeError: {
          path: group.rootAbs || group.files[0] || '',
          message: msg,
          isFolder: group.mode === 'folder',
        },
      });
      return false;
    }
    const info = openRes.value;
    if (group.mode === 'single') {
      useTreeStore.getState().clear();
      set({
        phase: 'workspace',
        mode: 'single',
        activeRootKey: null,
        rootAbs: null,
        workspaceName: null,
        generation: info.generation,
        watcherWarning: null,
        workspaceBanner: banner,
        singleFiles: group.files,
        activeSingleFile: group.files[0] ?? null,
        welcomeError: null,
      });
      return true;
    }

    const savedSession = get().sessions?.folders[info.rootKey] ?? null;
    useUIStore.getState().hydrateFromFolderSession(savedSession);
    set({
      phase: 'workspace',
      mode: 'folder',
      activeRootKey: info.rootKey,
      rootAbs: info.rootAbs,
      workspaceName: info.name,
      generation: info.generation,
      watcherWarning: info.watcherWarning ?? null,
      workspaceBanner: banner,
      singleFiles: [],
      activeSingleFile: null,
      welcomeError: null,
    });

    const cfgRes = await api.getConfig();
    if (reqId !== openSeq) return false;
    if (cfgRes.ok) {
      useSettingsStore.getState().hydrate(cfgRes.value, useSettingsStore.getState().systemTheme);
    }

    await useTreeStore
      .getState()
      .initRoot(info.rootKey, info.generation, savedSession?.expandedDirs);
    if (reqId !== openSeq) return false;
    if (group.files.length > 0 && group.files[0]) {
      const rel = relFromRoot(info.rootAbs, group.files[0]);
      if (rel) {
        useTreeStore.getState().setActiveFileRel(rel);
      }
    }
    get().scheduleSessionSave();
    return true;
  },

  setActiveSingleFile: (activeSingleFile) => set({ activeSingleFile }),

  closeWorkspace: async () => {
    openSeq += 1;
    await get().flushSessionSave();
    await api.closeWorkspace();
    useTreeStore.getState().clear();
    set((s) => ({
      phase: 'welcome',
      mode: null,
      activeRootKey: null,
      rootAbs: null,
      workspaceName: null,
      generation: s.generation + 1,
      watcherWarning: null,
      workspaceBanner: null,
      singleFiles: [],
      activeSingleFile: null,
    }));
    useToastsStore.getState().addToast({
      variant: 'info',
      message: ptBR.toasts.workspaceClosed,
    });
  },

  dismissBanner: () => set({ workspaceBanner: null, watcherWarning: null }),
  dismissWelcomeError: () => set({ welcomeError: null }),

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
      if (get().welcomeError?.path === targetPath) {
        set({ welcomeError: null });
      }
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
    const { activeRootKey, rootAbs, sessions } = get();
    if (!sessionDirty || !activeRootKey || !sessions) {
      return;
    }
    sessionDirty = false;
    const reqId = ++sessionSaveSeq;
    const next = buildUpdatedSessions(sessions, activeRootKey, rootAbs);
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
    openSeq += 1;
    themeSeq += 1;
    sessionSaveSeq += 1;
    clearSessionTimer();
    sessionDirty = false;
    setTreeLayoutListener(null);
    cleanupThemeListener?.();
    cleanupThemeListener = null;
    cleanupStateListener?.();
    cleanupStateListener = null;
    cleanupFSListener?.();
    cleanupFSListener = null;
    resetBackendEvents();
    eventsInitialized = false;
    useTreeStore.getState().clear();
    useSettingsStore.getState().reset();
    useUIStore.getState().reset();
    useToastsStore.getState().clearAll();
    set({
      phase: 'booting',
      connectionState: 'reconnecting',
      bootstrap: null,
      sessions: null,
      mode: null,
      activeRootKey: null,
      rootAbs: null,
      workspaceName: null,
      generation: 0,
      watcherWarning: null,
      workspaceBanner: null,
      singleFiles: [],
      activeSingleFile: null,
      welcomeError: null,
      errorMessage: null,
      isRefreshingTheme: false,
    });
  },
}));
