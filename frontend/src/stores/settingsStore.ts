import { create } from 'zustand';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import type { Config, ConfigPatch, SystemTheme } from '../services/transport';
import { applyThemeToDocument } from '../theme/apply';
import { type EffectiveTheme, resolveEffectiveTheme } from '../theme/resolve';
import { useToastsStore } from './toastsStore';

export const DEFAULT_CONFIG: Config = {
  version: 1,
  interface: { language: 'pt-BR' },
  appearance: {
    style: 'tomo',
    theme: 'system',
    adaptSystemColors: true,
    readingWidth: '720',
    readingFontSize: 16,
    editorFontSize: 14,
    uiZoom: 100,
  },
  editor: {
    autosave: true,
    autosaveDelayMs: 800,
    tabSize: '2',
    lineWrap: true,
    lineNumbers: false,
    vimMode: false,
    spellcheck: false,
  },
  files: {
    unresolvedLinkAction: 'sameFolder',
    restoreSession: true,
    confirmDelete: true,
  },
  recent: {
    folders: [],
    files: [],
  },
  ui: {
    lastSettingsSection: 'appearance',
  },
};

function detectBrowserPrefersDark(): boolean {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function mergeConfig(base: Config, patch: ConfigPatch): Config {
  return {
    version: base.version,
    interface: { ...base.interface, ...patch.interface },
    appearance: { ...base.appearance, ...patch.appearance },
    editor: { ...base.editor, ...patch.editor },
    files: { ...base.files, ...patch.files },
    recent: {
      folders: patch.recent?.folders ?? base.recent.folders,
      files: patch.recent?.files ?? base.recent.files,
    },
    ui: { ...base.ui, ...patch.ui },
  };
}

let updateSeq = 0;
let lastSavedConfig: Config = DEFAULT_CONFIG;
let mediaQuery: MediaQueryList | null = null;
let mediaListener: ((ev: MediaQueryListEvent) => void) | null = null;

export interface SettingsState {
  config: Config;
  systemTheme: SystemTheme | null;
  browserPrefersDark: boolean;
  effective: EffectiveTheme;
  isSaving: boolean;
  hydrate: (config: Config, systemTheme: SystemTheme | null) => void;
  setSystemTheme: (systemTheme: SystemTheme | null) => void;
  updateConfig: (patch: ConfigPatch) => Promise<boolean>;
  resetDefaults: () => Promise<boolean>;
  stepZoom: (delta: number) => Promise<boolean>;
  resetZoom: () => Promise<boolean>;
  reset: () => void;
}

const initialDark = detectBrowserPrefersDark();
const initialEffective = resolveEffectiveTheme(DEFAULT_CONFIG.appearance, null, initialDark);

export const useSettingsStore = create<SettingsState>((set, get) => ({
  config: DEFAULT_CONFIG,
  systemTheme: null,
  browserPrefersDark: initialDark,
  effective: initialEffective,
  isSaving: false,

  hydrate: (config, systemTheme) => {
    lastSavedConfig = config;
    const prefersDark = detectBrowserPrefersDark();
    const effective = resolveEffectiveTheme(config.appearance, systemTheme, prefersDark);
    applyThemeToDocument(effective, config.appearance);
    set({
      config,
      systemTheme,
      browserPrefersDark: prefersDark,
      effective,
    });

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !mediaQuery) {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaListener = (ev: MediaQueryListEvent) => {
        const state = get();
        const nextEffective = resolveEffectiveTheme(
          state.config.appearance,
          state.systemTheme,
          ev.matches,
        );
        applyThemeToDocument(nextEffective, state.config.appearance);
        set({ browserPrefersDark: ev.matches, effective: nextEffective });
      };
      mediaQuery.addEventListener('change', mediaListener);
    }
  },

  setSystemTheme: (systemTheme) => {
    const state = get();
    const effective = resolveEffectiveTheme(
      state.config.appearance,
      systemTheme,
      state.browserPrefersDark,
    );
    applyThemeToDocument(effective, state.config.appearance);
    set({ systemTheme, effective });
  },

  updateConfig: async (patch) => {
    const reqId = ++updateSeq;
    const optimistic = mergeConfig(get().config, patch);
    const optimisticEffective = resolveEffectiveTheme(
      optimistic.appearance,
      get().systemTheme,
      get().browserPrefersDark,
    );
    applyThemeToDocument(optimisticEffective, optimistic.appearance);
    set({
      config: optimistic,
      effective: optimisticEffective,
      isSaving: true,
    });

    const res = await api.updateConfig(patch);
    if (reqId !== updateSeq) {
      if (res.ok) lastSavedConfig = res.value;
      return res.ok;
    }

    if (!res.ok) {
      const rollback = lastSavedConfig;
      const rollbackEffective = resolveEffectiveTheme(
        rollback.appearance,
        get().systemTheme,
        get().browserPrefersDark,
      );
      applyThemeToDocument(rollbackEffective, rollback.appearance);
      set({
        config: rollback,
        effective: rollbackEffective,
        isSaving: false,
      });
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return false;
    }

    lastSavedConfig = res.value;
    const nextEffective = resolveEffectiveTheme(
      res.value.appearance,
      get().systemTheme,
      get().browserPrefersDark,
    );
    applyThemeToDocument(nextEffective, res.value.appearance);
    set({
      config: res.value,
      effective: nextEffective,
      isSaving: false,
    });
    return true;
  },

  resetDefaults: async () => {
    const reqId = ++updateSeq;
    set({ isSaving: true });
    const res = await api.resetConfig();
    if (reqId !== updateSeq) {
      return res.ok;
    }
    if (!res.ok) {
      set({ isSaving: false });
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return false;
    }

    const nextEffective = resolveEffectiveTheme(
      res.value.appearance,
      get().systemTheme,
      get().browserPrefersDark,
    );
    applyThemeToDocument(nextEffective, res.value.appearance);
    set({
      config: res.value,
      effective: nextEffective,
      isSaving: false,
    });
    useToastsStore.getState().addToast({
      variant: 'success',
      message: ptBR.toasts.configResetSuccess,
    });
    return true;
  },

  stepZoom: async (delta) => {
    const cur = get().config.appearance.uiZoom;
    const next = Math.min(200, Math.max(80, cur + delta));
    if (next === cur) return true;
    return get().updateConfig({ appearance: { uiZoom: next } });
  },

  resetZoom: async () => {
    return get().updateConfig({ appearance: { uiZoom: 100 } });
  },

  reset: () => {
    updateSeq += 1;
    if (mediaQuery && mediaListener) {
      mediaQuery.removeEventListener('change', mediaListener);
    }
    mediaQuery = null;
    mediaListener = null;
    const dark = detectBrowserPrefersDark();
    set({
      config: DEFAULT_CONFIG,
      systemTheme: null,
      browserPrefersDark: dark,
      effective: resolveEffectiveTheme(DEFAULT_CONFIG.appearance, null, dark),
      isSaving: false,
    });
  },
}));
