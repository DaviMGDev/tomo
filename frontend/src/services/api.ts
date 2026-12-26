import { HttpBackendTransport } from './httpTransport';
import type {
  BackendTransport,
  BootstrapPayload,
  BuildInfo,
  Config,
  ConfigPatch,
  Result,
  Sessions,
  SystemTheme,
} from './transport';

let activeTransport: BackendTransport | null = null;

export function getTransport(): BackendTransport {
  if (!activeTransport) {
    activeTransport = new HttpBackendTransport();
  }
  return activeTransport;
}

export function setTransport(transport: BackendTransport | null): void {
  if (activeTransport && activeTransport !== transport) {
    activeTransport.dispose();
  }
  activeTransport = transport;
}

export const api = {
  bootstrap(): Promise<Result<BootstrapPayload>> {
    return getTransport().invoke<BootstrapPayload>('AppService', 'Bootstrap');
  },
  ready(): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('AppService', 'Ready');
  },
  getSystemTheme(): Promise<Result<SystemTheme>> {
    return getTransport().invoke<SystemTheme>('AppService', 'GetSystemTheme');
  },
  getBuildInfo(): Promise<Result<BuildInfo>> {
    return getTransport().invoke<BuildInfo>('AppService', 'GetBuildInfo');
  },
  openAppDataFolder(): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('AppService', 'OpenAppDataFolder');
  },
  openLogsFolder(): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('AppService', 'OpenLogsFolder');
  },
  openExternal(url: string): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('AppService', 'OpenExternal', { url });
  },
  getConfig(): Promise<Result<Config>> {
    return getTransport().invoke<Config>('ConfigService', 'GetConfig');
  },
  updateConfig(patch: ConfigPatch): Promise<Result<Config>> {
    return getTransport().invoke<Config>(
      'ConfigService',
      'UpdateConfig',
      patch as Record<string, unknown>,
    );
  },
  resetConfig(): Promise<Result<Config>> {
    return getTransport().invoke<Config>('ConfigService', 'ResetConfig');
  },
  loadSessions(): Promise<Result<Sessions>> {
    return getTransport().invoke<Sessions>('SessionService', 'LoadSessions');
  },
  saveSessions(state: Sessions): Promise<Result<Sessions>> {
    return getTransport().invoke<Sessions>(
      'SessionService',
      'SaveSessions',
      state as unknown as Record<string, unknown>,
    );
  },
};
