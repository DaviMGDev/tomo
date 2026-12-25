import { HttpBackendTransport } from './httpTransport';
import type {
  BackendTransport,
  BootstrapPayload,
  BuildInfo,
  Result,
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
};
