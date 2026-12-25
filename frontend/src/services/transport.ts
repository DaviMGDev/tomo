export type ErrorCode =
  | 'NOT_FOUND'
  | 'OUTSIDE_ROOT'
  | 'CONFLICT'
  | 'REMOVED'
  | 'READ_ONLY'
  | 'ENCODING'
  | 'BINARY'
  | 'INVALID_NAME'
  | 'INVALID_ARGS'
  | 'TOO_LARGE'
  | 'PERMISSION'
  | 'IO'
  | 'CANCELLED'
  | 'PARTIAL';

export interface ServiceError {
  code: ErrorCode;
  message: string;
  path?: string;
}

export type Result<T> =
  { ok: true; value: T; error?: never } | { ok: false; value?: unknown; error: ServiceError };

export type RuntimeMode = 'web' | 'desktop';
export type ColorScheme = 'light' | 'dark';
export type VisualStyle = 'tomo' | 'auto' | 'fluent' | 'gtk' | 'qt';
export type ResolvedStyle = Exclude<VisualStyle, 'auto'>;

export interface ThemePalette {
  accent?: string;
  onAccent?: string;
  bgContent?: string;
  bgChrome?: string;
  fg?: string;
}

export interface SystemTheme {
  colorScheme: ColorScheme;
  suggestedStyle: VisualStyle;
  palette?: ThemePalette;
}

export interface Capabilities {
  windowControls: boolean;
  nativeDialogs: boolean;
  singleInstance: boolean;
  defaultAppsSettings: boolean;
  supportsMica: boolean;
}

export interface AppDirs {
  dataDir: string;
  cacheDir: string;
  logsDir: string;
  backupsDir: string;
  indexDir: string;
}

export interface BuildInfo {
  name: string;
  version: string;
  commit: string;
  buildDate: string;
  runtimeMode: RuntimeMode;
  platform: string;
  webview?: string;
  license: string;
}

export interface BootstrapPayload {
  version: string;
  runtime: RuntimeMode;
  capabilities: Capabilities;
  systemTheme: SystemTheme;
  paths: AppDirs;
  pendingOpens: string[];
  build: BuildInfo;
}

export const BACKEND_EVENT_NAMES = [
  'fs:changed',
  'cli:open',
  'app:closeRequested',
  'app:systemThemeChanged',
  'app:windowState',
] as const;

export type BackendEventName = (typeof BACKEND_EVENT_NAMES)[number];

export interface BackendEvent<TPayload = unknown> {
  name: BackendEventName;
  payload: TPayload;
  generation: number;
  timestamp: number;
}

export type ConnectionState = 'connected' | 'reconnecting';

export interface BackendTransport {
  invoke<T>(service: string, method: string, params?: Record<string, unknown>): Promise<Result<T>>;
  subscribe(listener: (event: BackendEvent) => void): () => void;
  onConnectionState(listener: (state: ConnectionState) => void): () => void;
  getAssetUrl(rootKey: string, relPath: string, rev?: string): string;
  dispose(): void;
}
