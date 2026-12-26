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
  | { ok: true; value: T; error?: ServiceError }
  | { ok: false; value?: unknown; error: ServiceError };

export type RuntimeMode = 'web' | 'desktop';
export type ColorScheme = 'light' | 'dark';
export type ThemeMode = 'light' | 'dark' | 'system';
export type VisualStyle = 'tomo' | 'auto' | 'fluent' | 'gtk' | 'qt';
export type ResolvedStyle = Exclude<VisualStyle, 'auto'>;
export type ReadingWidth = '720' | '900' | 'full';
export type TabSize = '2' | '4' | 'tab';
export type UnresolvedLinkAction = 'sameFolder' | 'root' | 'ask';
export type SettingsSection = 'appearance' | 'editor' | 'files' | 'shortcuts' | 'about';
export type SidebarPanel = 'files' | 'search' | 'tags';
export type RightPanelTab = 'outline' | 'backlinks';
export type ViewMode = 'edit' | 'read' | 'split';

export type OpenMode = 'folder' | 'single';
export type EntryKind = 'dir' | 'note' | 'txt' | 'image';

export interface OpenGroup {
  mode: OpenMode;
  rootAbs: string;
  rootKey: string;
  files: string[];
  fromDir: boolean;
}

export interface IgnoredEntry {
  path: string;
  reason: string;
}

export interface OpenPlan {
  groups: OpenGroup[];
  winner: number;
  ignored: IgnoredEntry[];
  warnings: string[];
}

export interface WorkspaceInfo {
  rootKey: string;
  rootAbs: string;
  name: string;
  mode: OpenMode;
  generation: number;
  watcherWarning?: string;
}

export interface TreeEntry {
  name: string;
  relPath: string;
  kind: EntryKind;
  hasChildren?: boolean;
}

export interface ListDirResult {
  entries: TreeEntry[];
  truncated: boolean;
}

export interface BrowseEntry {
  name: string;
  absPath: string;
  isDir: boolean;
  kind?: EntryKind;
}

export interface BrowseDirResult {
  currentAbs: string;
  parentAbs?: string;
  homeAbs?: string;
  entries: BrowseEntry[];
}

export interface RenameResult {
  fromRel: string;
  toRel: string;
  kind: EntryKind;
}

export interface TrashFailure {
  relPath: string;
  message: string;
}

export interface TrashResult {
  trashed: string[];
  failed: TrashFailure[];
}

export interface FSChangeBatch {
  generation: number;
  added: string[];
  modified: string[];
  removed: string[];
  warning?: string;
}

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

export interface InterfaceConfig {
  language: string;
}

export interface AppearanceConfig {
  style: VisualStyle;
  theme: ThemeMode;
  adaptSystemColors: boolean;
  readingWidth: ReadingWidth;
  readingFontSize: number;
  editorFontSize: number;
  uiZoom: number;
}

export interface EditorConfig {
  autosave: boolean;
  autosaveDelayMs: number;
  tabSize: TabSize;
  lineWrap: boolean;
  lineNumbers: boolean;
  vimMode: boolean;
  spellcheck: boolean;
}

export interface FilesConfig {
  unresolvedLinkAction: UnresolvedLinkAction;
  restoreSession: boolean;
  confirmDelete: boolean;
}

export interface RecentItem {
  path: string;
  openedAt: number;
}

export interface RecentConfig {
  folders: RecentItem[];
  files: RecentItem[];
}

export interface UIConfig {
  lastSettingsSection: SettingsSection;
}

export interface Config {
  version: number;
  interface: InterfaceConfig;
  appearance: AppearanceConfig;
  editor: EditorConfig;
  files: FilesConfig;
  recent: RecentConfig;
  ui: UIConfig;
}

export interface ConfigPatch {
  interface?: Partial<InterfaceConfig>;
  appearance?: Partial<AppearanceConfig>;
  editor?: Partial<EditorConfig>;
  files?: Partial<FilesConfig>;
  recent?: Partial<RecentConfig>;
  ui?: Partial<UIConfig>;
}

export interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface CursorPos {
  line: number;
  ch: number;
}

export interface TabSession {
  relPath?: string;
  absPath?: string;
  viewMode: ViewMode;
  cursor: CursorPos;
  scrollTop: number;
}

export interface PanelState {
  visible: boolean;
  width: number;
  panel: string;
}

export interface HistoryEntry {
  relPath: string;
  line: number;
}

export interface LooseSession {
  tabs: TabSession[];
  activeTab: number;
}

export interface FolderSession {
  displayPath: string;
  lastOpenedAt: number;
  tabs: TabSession[];
  activeTab: number;
  expandedDirs: string[];
  sidebar: PanelState;
  rightPanel: PanelState;
  splitRatio: number;
  history: HistoryEntry[];
  closedStack: string[];
}

export interface Sessions {
  version: number;
  window: WindowState;
  loose: LooseSession;
  folders: Record<string, FolderSession>;
}

export interface BootstrapPayload {
  version: string;
  runtime: RuntimeMode;
  capabilities: Capabilities;
  systemTheme: SystemTheme;
  paths: AppDirs;
  pendingOpens: OpenPlan[];
  build: BuildInfo;
  config: Config;
  sessions: Sessions;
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
