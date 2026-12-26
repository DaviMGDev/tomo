import type {
  BackendEvent,
  BackendTransport,
  BootstrapPayload,
  Config,
  ConfigPatch,
  ConnectionState,
  Result,
  Sessions,
} from '../services/transport';
import { DEFAULT_CONFIG } from '../stores/settingsStore';

export function makeDefaultSessions(): Sessions {
  return {
    version: 1,
    window: { x: 100, y: 80, width: 1440, height: 900, maximized: false },
    loose: { tabs: [], activeTab: 0 },
    folders: {},
  };
}

export function makeBootstrapPayload(overrides?: Partial<BootstrapPayload>): BootstrapPayload {
  return {
    version: '0.1.0-dev',
    runtime: 'web',
    capabilities: {
      windowControls: false,
      nativeDialogs: false,
      singleInstance: false,
      defaultAppsSettings: false,
      supportsMica: false,
    },
    systemTheme: {
      colorScheme: 'light',
      suggestedStyle: 'gtk',
    },
    paths: {
      dataDir: '/tmp/tomo-test/data',
      cacheDir: '/tmp/tomo-test/cache',
      logsDir: '/tmp/tomo-test/logs',
      backupsDir: '/tmp/tomo-test/backups',
      indexDir: '/tmp/tomo-test/index',
    },
    pendingOpens: [],
    build: {
      name: 'Tomo',
      version: '0.1.0-dev',
      commit: 'abc1234',
      buildDate: '2026-12-26',
      runtimeMode: 'web',
      platform: 'linux/amd64',
      license: 'MIT',
    },
    config: structuredClone(DEFAULT_CONFIG),
    sessions: makeDefaultSessions(),
    ...overrides,
  };
}

export interface MockTransportHandle {
  transport: BackendTransport;
  emitEvent: (ev: BackendEvent) => void;
  setConnectionState: (state: ConnectionState) => void;
  getConfig: () => Config;
  calls: { service: string; method: string; params?: Record<string, unknown> }[];
}

export function createMockTransport(options?: {
  bootstrap?: BootstrapPayload;
  bootstrapError?: { code: 'IO' | 'NOT_FOUND'; message: string };
  workspaceHandler?: (
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<Result<unknown>> | Result<unknown>;
}): MockTransportHandle {
  const payload = options?.bootstrap ?? makeBootstrapPayload();
  let currentConfig: Config = structuredClone(payload.config);
  let currentSessions: Sessions = structuredClone(payload.sessions);
  const eventListeners = new Set<(ev: BackendEvent) => void>();
  const stateListeners = new Set<(state: ConnectionState) => void>();
  const calls: { service: string; method: string; params?: Record<string, unknown> }[] = [];

  const transport: BackendTransport = {
    async invoke<T>(
      service: string,
      method: string,
      params?: Record<string, unknown>,
    ): Promise<Result<T>> {
      calls.push({ service, method, params });

      if (service === 'WorkspaceService' && options?.workspaceHandler) {
        return (await options.workspaceHandler(method, params)) as Result<T>;
      }

      if (service === 'AppService' && method === 'Bootstrap') {
        if (options?.bootstrapError) {
          return { ok: false, error: options.bootstrapError };
        }
        return {
          ok: true,
          value: {
            ...payload,
            config: structuredClone(currentConfig),
            sessions: structuredClone(currentSessions),
          } as T,
        };
      }
      if (service === 'AppService' && method === 'Ready') {
        return { ok: true, value: {} as T };
      }
      if (service === 'AppService' && method === 'GetSystemTheme') {
        return { ok: true, value: payload.systemTheme as T };
      }
      if (service === 'AppService' && method === 'OpenAppDataFolder') {
        return { ok: true, value: {} as T };
      }
      if (service === 'AppService' && method === 'OpenLogsFolder') {
        return { ok: true, value: {} as T };
      }
      if (service === 'ConfigService' && method === 'GetConfig') {
        return { ok: true, value: structuredClone(currentConfig) as T };
      }
      if (service === 'ConfigService' && method === 'UpdateConfig') {
        const patch = (params ?? {}) as ConfigPatch;
        currentConfig = {
          ...currentConfig,
          interface: { ...currentConfig.interface, ...patch.interface },
          appearance: { ...currentConfig.appearance, ...patch.appearance },
          editor: { ...currentConfig.editor, ...patch.editor },
          files: { ...currentConfig.files, ...patch.files },
          recent: {
            folders: patch.recent?.folders ?? currentConfig.recent.folders,
            files: patch.recent?.files ?? currentConfig.recent.files,
          },
          ui: { ...currentConfig.ui, ...patch.ui },
        };
        return { ok: true, value: structuredClone(currentConfig) as T };
      }
      if (service === 'ConfigService' && method === 'ResetConfig') {
        const recent = currentConfig.recent;
        currentConfig = { ...structuredClone(DEFAULT_CONFIG), recent };
        return { ok: true, value: structuredClone(currentConfig) as T };
      }
      if (service === 'SessionService' && method === 'LoadSessions') {
        return { ok: true, value: structuredClone(currentSessions) as T };
      }
      if (service === 'SessionService' && method === 'SaveSessions') {
        currentSessions = structuredClone(params as unknown as Sessions);
        return { ok: true, value: structuredClone(currentSessions) as T };
      }
      return { ok: false, error: { code: 'NOT_FOUND', message: `${service}.${method}` } };
    },
    subscribe(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    onConnectionState(listener) {
      stateListeners.add(listener);
      listener('connected');
      return () => stateListeners.delete(listener);
    },
    getAssetUrl(rootKey, relPath) {
      return `/assets/${encodeURIComponent(rootKey)}/${relPath.split('/').map(encodeURIComponent).join('/')}`;
    },
    dispose() {
      eventListeners.clear();
      stateListeners.clear();
    },
  };

  return {
    transport,
    emitEvent: (ev) => {
      for (const l of eventListeners) l(ev);
    },
    setConnectionState: (state) => {
      for (const l of stateListeners) l(state);
    },
    getConfig: () => structuredClone(currentConfig),
    calls,
  };
}
