import { create } from 'zustand';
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
  ColorScheme,
  ConnectionState,
  ResolvedStyle,
  SystemTheme,
} from '../services/transport';

export type AppPhase = 'booting' | 'ready' | 'error';

export interface AppState {
  phase: AppPhase;
  connectionState: ConnectionState;
  bootstrap: BootstrapPayload | null;
  errorMessage: string | null;
  colorScheme: ColorScheme;
  style: ResolvedStyle;
  isRefreshingTheme: boolean;
  startBootstrap: () => Promise<void>;
  refreshSystemTheme: () => Promise<void>;
  toggleColorScheme: () => void;
  setColorScheme: (scheme: ColorScheme) => void;
  reset: () => void;
}

function normalizeColorScheme(raw: unknown): ColorScheme {
  return raw === 'dark' ? 'dark' : 'light';
}

function applyThemeAttributes(style: ResolvedStyle, colorScheme: ColorScheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.style = style;
  document.documentElement.dataset.colorScheme = colorScheme;
}

function detectInitialColorScheme(): ColorScheme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

let eventsInitialized = false;
let cleanupThemeListener: (() => void) | null = null;
let cleanupStateListener: (() => void) | null = null;
let bootstrapSeq = 0;
let themeSeq = 0;

export const useAppStore = create<AppState>((set, get) => ({
  phase: 'booting',
  connectionState: 'reconnecting',
  bootstrap: null,
  errorMessage: null,
  colorScheme: detectInitialColorScheme(),
  style: 'tomo',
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
        const nextScheme = normalizeColorScheme(event.payload.colorScheme);
        const nextTheme: SystemTheme = {
          ...event.payload,
          colorScheme: nextScheme,
        };
        set({
          bootstrap: {
            ...current,
            systemTheme: nextTheme,
          },
          colorScheme: nextScheme,
        });
        applyThemeAttributes(get().style, nextScheme);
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

    const nextScheme = normalizeColorScheme(res.value.systemTheme?.colorScheme);
    applyThemeAttributes('tomo', nextScheme);

    set({
      phase: 'ready',
      bootstrap: {
        ...res.value,
        systemTheme: {
          ...res.value.systemTheme,
          colorScheme: nextScheme,
        },
      },
      errorMessage: null,
      style: 'tomo',
      colorScheme: nextScheme,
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
        set({ errorMessage: formatServiceError(res.error) });
        return;
      }
      const nextScheme = normalizeColorScheme(res.value.colorScheme);
      set({
        bootstrap: {
          ...latest,
          systemTheme: {
            ...res.value,
            colorScheme: nextScheme,
          },
        },
        colorScheme: nextScheme,
        errorMessage: null,
      });
      applyThemeAttributes(get().style, nextScheme);
    } finally {
      if (reqId === themeSeq) {
        set({ isRefreshingTheme: false });
      }
    }
  },

  toggleColorScheme: () => {
    const next: ColorScheme = get().colorScheme === 'dark' ? 'light' : 'dark';
    get().setColorScheme(next);
  },

  setColorScheme: (scheme: ColorScheme) => {
    const safe = normalizeColorScheme(scheme);
    applyThemeAttributes(get().style, safe);
    set({ colorScheme: safe });
  },

  reset: () => {
    bootstrapSeq += 1;
    themeSeq += 1;
    cleanupThemeListener?.();
    cleanupThemeListener = null;
    cleanupStateListener?.();
    cleanupStateListener = null;
    resetBackendEvents();
    eventsInitialized = false;
    set({
      phase: 'booting',
      connectionState: 'reconnecting',
      bootstrap: null,
      errorMessage: null,
      style: 'tomo',
      colorScheme: detectInitialColorScheme(),
      isRefreshingTheme: false,
    });
  },
}));
