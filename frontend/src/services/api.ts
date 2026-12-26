import { HttpBackendTransport } from './httpTransport';
import type {
  BackendTransport,
  BootstrapPayload,
  BrowseDirResult,
  BuildInfo,
  Config,
  ConfigPatch,
  ListDirResult,
  OpenMode,
  OpenPlan,
  RenameResult,
  Result,
  Sessions,
  SystemTheme,
  TrashResult,
  WorkspaceInfo,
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
  planOpen(paths: string[], cwd = ''): Promise<Result<OpenPlan>> {
    return getTransport().invoke<OpenPlan>('WorkspaceService', 'PlanOpen', { paths, cwd });
  },
  openWorkspace(rootAbs: string, mode: OpenMode = 'folder'): Promise<Result<WorkspaceInfo>> {
    return getTransport().invoke<WorkspaceInfo>('WorkspaceService', 'OpenWorkspace', {
      rootAbs,
      mode,
    });
  },
  closeWorkspace(): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('WorkspaceService', 'CloseWorkspace');
  },
  listDirectory(rootKey: string, relDir = ''): Promise<Result<ListDirResult>> {
    return getTransport().invoke<ListDirResult>('WorkspaceService', 'ListDirectory', {
      rootKey,
      relDir,
    });
  },
  listFolders(rootKey: string): Promise<Result<string[]>> {
    return getTransport().invoke<string[]>('WorkspaceService', 'ListFolders', { rootKey });
  },
  browseDirectory(absPath = ''): Promise<Result<BrowseDirResult>> {
    return getTransport().invoke<BrowseDirResult>('WorkspaceService', 'BrowseDirectory', {
      absPath,
    });
  },
  createNote(rootKey: string, dirRel = '', name = ''): Promise<Result<{ relPath: string }>> {
    return getTransport().invoke<{ relPath: string }>('WorkspaceService', 'CreateNote', {
      rootKey,
      dirRel,
      name,
    });
  },
  createFolder(rootKey: string, dirRel = '', name = ''): Promise<Result<{ relPath: string }>> {
    return getTransport().invoke<{ relPath: string }>('WorkspaceService', 'CreateFolder', {
      rootKey,
      dirRel,
      name,
    });
  },
  renameEntry(rootKey: string, fromRel: string, toRel: string): Promise<Result<RenameResult>> {
    return getTransport().invoke<RenameResult>('WorkspaceService', 'RenameEntry', {
      rootKey,
      fromRel,
      toRel,
    });
  },
  moveFile(
    rootKey: string,
    fromRel: string,
    destDirRel: string,
  ): Promise<Result<{ newRel: string }>> {
    return getTransport().invoke<{ newRel: string }>('WorkspaceService', 'MoveFile', {
      rootKey,
      fromRel,
      destDirRel,
    });
  },
  trashEntries(rootKey: string, relPaths: string[]): Promise<Result<TrashResult>> {
    return getTransport().invoke<TrashResult>('WorkspaceService', 'TrashEntries', {
      rootKey,
      relPaths,
    });
  },
  revealInFileManager(rootKey: string, relPath = ''): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('WorkspaceService', 'RevealInFileManager', {
      rootKey,
      relPath,
    });
  },
  openWithDefault(rootKey: string, relPath: string): Promise<Result<Record<string, never>>> {
    return getTransport().invoke<Record<string, never>>('WorkspaceService', 'OpenWithDefault', {
      rootKey,
      relPath,
    });
  },
};
