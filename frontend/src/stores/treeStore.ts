import { create } from 'zustand';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import type { FSChangeBatch, TreeEntry } from '../services/transport';
import { useToastsStore } from './toastsStore';

function parentDirOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? '' : relPath.slice(0, idx);
}

function baseNameOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? relPath : relPath.slice(idx + 1);
}

let onTreeLayoutChange: (() => void) | null = null;

export function setTreeLayoutListener(listener: (() => void) | null): void {
  onTreeLayoutChange = listener;
}

export interface TreeState {
  rootKey: string | null;
  generation: number;
  childrenByDir: Record<string, TreeEntry[]>;
  truncatedByDir: Record<string, boolean>;
  loadingDirs: Record<string, boolean>;
  dirErrors: Record<string, string>;
  expandedDirs: string[];
  selectedRel: string | null;
  activeFileRel: string | null;
  renamingRel: string | null;
  renameError: string | null;
  initRoot: (rootKey: string, generation: number, expanded?: string[]) => Promise<void>;
  clear: () => void;
  loadDir: (relDir: string, force?: boolean) => Promise<void>;
  toggleDir: (relDir: string) => Promise<void>;
  expandDir: (relDir: string) => Promise<void>;
  collapseDir: (relDir: string) => void;
  collapseAll: () => void;
  refreshDir: (relDir: string) => Promise<void>;
  refreshLoadedDirs: () => Promise<void>;
  setSelectedRel: (rel: string | null) => void;
  setActiveFileRel: (rel: string | null) => void;
  startRename: (rel: string) => void;
  cancelRename: () => void;
  commitRename: (fromRel: string, newBaseName: string) => Promise<boolean>;
  createNote: (dirRel?: string, name?: string) => Promise<string | null>;
  createFolder: (dirRel?: string, name?: string) => Promise<string | null>;
  moveFile: (fromRel: string, destDirRel: string) => Promise<string | null>;
  trashEntries: (relPaths: string[]) => Promise<boolean>;
  handleFSBatch: (batch: FSChangeBatch) => Promise<void>;
  getEntry: (relPath: string) => TreeEntry | undefined;
}

const seqByDir = new Map<string, number>();

function nextDirSeq(relDir: string): number {
  const next = (seqByDir.get(relDir) ?? 0) + 1;
  seqByDir.set(relDir, next);
  return next;
}

function isStale(reqRootKey: string, reqGen: number, state: TreeState): boolean {
  return state.rootKey !== reqRootKey || state.generation !== reqGen;
}

export const useTreeStore = create<TreeState>((set, get) => ({
  rootKey: null,
  generation: 0,
  childrenByDir: {},
  truncatedByDir: {},
  loadingDirs: {},
  dirErrors: {},
  expandedDirs: [],
  selectedRel: null,
  activeFileRel: null,
  renamingRel: null,
  renameError: null,

  initRoot: async (rootKey, generation, expanded = []) => {
    seqByDir.clear();
    const uniqueExpanded = Array.from(new Set(expanded.filter((d) => d !== '')));
    set({
      rootKey,
      generation,
      childrenByDir: {},
      truncatedByDir: {},
      loadingDirs: {},
      dirErrors: {},
      expandedDirs: uniqueExpanded,
      selectedRel: null,
      activeFileRel: null,
      renamingRel: null,
      renameError: null,
    });
    await get().loadDir('', true);
    if (isStale(rootKey, generation, get())) return;
    await Promise.all(uniqueExpanded.map((dir) => get().loadDir(dir, true)));
  },

  clear: () => {
    seqByDir.clear();
    set({
      rootKey: null,
      generation: 0,
      childrenByDir: {},
      truncatedByDir: {},
      loadingDirs: {},
      dirErrors: {},
      expandedDirs: [],
      selectedRel: null,
      activeFileRel: null,
      renamingRel: null,
      renameError: null,
    });
  },

  loadDir: async (relDir, force = false) => {
    const state = get();
    if (!state.rootKey) return;
    if (!force && relDir in state.childrenByDir) return;

    const reqRoot = state.rootKey;
    const reqGen = state.generation;
    const reqId = nextDirSeq(relDir);

    set((s) => {
      const nextErr = { ...s.dirErrors };
      delete nextErr[relDir];
      return {
        loadingDirs: { ...s.loadingDirs, [relDir]: true },
        dirErrors: nextErr,
      };
    });

    const res = await api.listDirectory(reqRoot, relDir);
    if (isStale(reqRoot, reqGen, get()) || seqByDir.get(relDir) !== reqId) return;

    set((s) => {
      const nextLoading = { ...s.loadingDirs };
      delete nextLoading[relDir];
      if (!res.ok) {
        return {
          loadingDirs: nextLoading,
          dirErrors: { ...s.dirErrors, [relDir]: formatServiceError(res.error) },
        };
      }
      const nextErr = { ...s.dirErrors };
      delete nextErr[relDir];
      return {
        loadingDirs: nextLoading,
        dirErrors: nextErr,
        childrenByDir: { ...s.childrenByDir, [relDir]: res.value.entries ?? [] },
        truncatedByDir: { ...s.truncatedByDir, [relDir]: res.value.truncated },
      };
    });
  },

  toggleDir: async (relDir) => {
    if (get().expandedDirs.includes(relDir)) {
      get().collapseDir(relDir);
    } else {
      await get().expandDir(relDir);
    }
  },

  expandDir: async (relDir) => {
    if (!relDir) return;
    set((s) => ({
      expandedDirs: s.expandedDirs.includes(relDir) ? s.expandedDirs : [...s.expandedDirs, relDir],
    }));
    onTreeLayoutChange?.();
    await get().loadDir(relDir, false);
  },

  collapseDir: (relDir) => {
    set((s) => ({
      expandedDirs: s.expandedDirs.filter((d) => d !== relDir),
    }));
    onTreeLayoutChange?.();
  },

  collapseAll: () => {
    set({ expandedDirs: [] });
    onTreeLayoutChange?.();
  },

  refreshDir: async (relDir) => {
    await get().loadDir(relDir, true);
  },

  refreshLoadedDirs: async () => {
    const state = get();
    if (!state.rootKey) return;
    const dirs = Array.from(new Set(['', ...state.expandedDirs]));
    await Promise.all(dirs.map((d) => get().loadDir(d, true)));
  },

  setSelectedRel: (selectedRel) => set({ selectedRel }),
  setActiveFileRel: (activeFileRel) => set({ activeFileRel, selectedRel: activeFileRel }),

  startRename: (rel) => set({ renamingRel: rel, renameError: null, selectedRel: rel }),
  cancelRename: () => set({ renamingRel: null, renameError: null }),

  commitRename: async (fromRel, newBaseName) => {
    const { rootKey, generation } = get();
    if (!rootKey) return false;
    const trimmed = newBaseName.trim();
    if (!trimmed || trimmed.includes('/') || trimmed.includes('\\')) {
      set({ renameError: ptBR.tree.invalidName });
      return false;
    }
    const parent = parentDirOf(fromRel);
    const toRel = parent ? `${parent}/${trimmed}` : trimmed;
    if (toRel === fromRel) {
      set({ renamingRel: null, renameError: null });
      return true;
    }
    const res = await api.renameEntry(rootKey, fromRel, toRel);
    if (isStale(rootKey, generation, get())) return false;
    if (!res.ok) {
      const msg =
        res.error.code === 'CONFLICT'
          ? ptBR.tree.collisionName
          : res.error.code === 'INVALID_NAME'
            ? ptBR.tree.invalidName
            : formatServiceError(res.error);
      set({ renameError: msg });
      return false;
    }
    const renamed = res.value;
    set((s) => {
      const mapPath = (p: string) => {
        if (p === renamed.fromRel) return renamed.toRel;
        if (p.startsWith(`${renamed.fromRel}/`)) {
          return `${renamed.toRel}${p.slice(renamed.fromRel.length)}`;
        }
        return p;
      };
      return {
        renamingRel: null,
        renameError: null,
        selectedRel: s.selectedRel ? mapPath(s.selectedRel) : null,
        activeFileRel: s.activeFileRel ? mapPath(s.activeFileRel) : null,
        expandedDirs: s.expandedDirs.map(mapPath),
      };
    });
    await get().refreshDir(parent);
    if (isStale(rootKey, generation, get())) return false;
    if (renamed.kind === 'dir') {
      await get().refreshDir(renamed.toRel);
    }
    useToastsStore.getState().addToast({
      variant: 'info',
      message: `${ptBR.toasts.entryRenamed} ${baseNameOf(renamed.toRel)}`,
    });
    return true;
  },

  createNote: async (dirRel = '', name = '') => {
    const { rootKey, generation } = get();
    if (!rootKey) return null;
    const res = await api.createNote(rootKey, dirRel, name);
    if (isStale(rootKey, generation, get())) return null;
    if (!res.ok) {
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return null;
    }
    const createdRel = res.value.relPath;
    if (dirRel) {
      await get().expandDir(dirRel);
      if (isStale(rootKey, generation, get())) return null;
    }
    await get().refreshDir(dirRel);
    if (isStale(rootKey, generation, get())) return null;
    set({
      selectedRel: createdRel,
      activeFileRel: createdRel,
      renamingRel: name ? null : createdRel,
      renameError: null,
    });
    useToastsStore.getState().addToast({
      variant: 'info',
      message: `${ptBR.toasts.noteCreated} ${baseNameOf(createdRel)}`,
    });
    return createdRel;
  },

  createFolder: async (dirRel = '', name = '') => {
    const { rootKey, generation } = get();
    if (!rootKey) return null;
    const res = await api.createFolder(rootKey, dirRel, name);
    if (isStale(rootKey, generation, get())) return null;
    if (!res.ok) {
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return null;
    }
    const createdRel = res.value.relPath;
    if (dirRel) {
      await get().expandDir(dirRel);
      if (isStale(rootKey, generation, get())) return null;
    }
    await get().refreshDir(dirRel);
    if (isStale(rootKey, generation, get())) return null;
    set({
      selectedRel: createdRel,
      renamingRel: name ? null : createdRel,
      renameError: null,
    });
    useToastsStore.getState().addToast({
      variant: 'info',
      message: `${ptBR.toasts.folderCreated} ${baseNameOf(createdRel)}`,
    });
    return createdRel;
  },

  moveFile: async (fromRel, destDirRel) => {
    const { rootKey, generation } = get();
    if (!rootKey) return null;
    const res = await api.moveFile(rootKey, fromRel, destDirRel);
    if (isStale(rootKey, generation, get())) return null;
    if (!res.ok) {
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return null;
    }
    const newRel = res.value.newRel;
    const oldParent = parentDirOf(fromRel);
    set((s) => ({
      selectedRel: s.selectedRel === fromRel ? newRel : s.selectedRel,
      activeFileRel: s.activeFileRel === fromRel ? newRel : s.activeFileRel,
    }));
    await get().refreshDir(oldParent);
    if (isStale(rootKey, generation, get())) return null;
    if (destDirRel !== oldParent) {
      await get().expandDir(destDirRel);
      if (isStale(rootKey, generation, get())) return null;
      await get().refreshDir(destDirRel);
    }
    useToastsStore.getState().addToast({
      variant: 'info',
      message: `${ptBR.toasts.fileMoved} /${destDirRel || ''}`,
    });
    return newRel;
  },

  trashEntries: async (relPaths) => {
    const { rootKey, generation } = get();
    if (!rootKey || relPaths.length === 0) return false;
    const res = await api.trashEntries(rootKey, relPaths);
    if (isStale(rootKey, generation, get())) return false;
    if (!res.ok) {
      useToastsStore.getState().addToast({
        variant: 'danger',
        message: formatServiceError(res.error),
      });
      return false;
    }
    const trashed = new Set(res.value.trashed ?? []);
    const dirsToRefresh = new Set<string>();
    for (const p of trashed) {
      dirsToRefresh.add(parentDirOf(p));
    }
    set((s) => {
      const removed = (p: string) =>
        trashed.has(p) || Array.from(trashed).some((t) => p.startsWith(`${t}/`));
      return {
        selectedRel: s.selectedRel && removed(s.selectedRel) ? null : s.selectedRel,
        activeFileRel: s.activeFileRel && removed(s.activeFileRel) ? null : s.activeFileRel,
        expandedDirs: s.expandedDirs.filter((d) => !removed(d)),
        renamingRel: s.renamingRel && removed(s.renamingRel) ? null : s.renamingRel,
        renameError: s.renamingRel && removed(s.renamingRel) ? null : s.renameError,
      };
    });
    await Promise.all(Array.from(dirsToRefresh).map((d) => get().refreshDir(d)));
    if (res.value.failed && res.value.failed.length > 0) {
      useToastsStore.getState().addToast({
        variant: 'warning',
        message: ptBR.toasts.trashPartial,
      });
      return trashed.size > 0;
    }
    useToastsStore.getState().addToast({
      variant: 'info',
      message: trashed.size === 1 ? ptBR.toasts.trashedSingle : ptBR.toasts.trashedMulti,
    });
    return true;
  },

  handleFSBatch: async (batch) => {
    const state = get();
    if (!state.rootKey || batch.generation !== state.generation) {
      return;
    }
    const removedSet = new Set(batch.removed ?? []);
    if (removedSet.size > 0) {
      const isGone = (p: string) =>
        removedSet.has(p) || Array.from(removedSet).some((r) => p.startsWith(`${r}/`));
      set((s) => {
        const nextChildren = { ...s.childrenByDir };
        for (const key of Object.keys(nextChildren)) {
          if (key !== '' && isGone(key)) {
            delete nextChildren[key];
          }
        }
        return {
          childrenByDir: nextChildren,
          selectedRel: s.selectedRel && isGone(s.selectedRel) ? null : s.selectedRel,
          activeFileRel: s.activeFileRel && isGone(s.activeFileRel) ? null : s.activeFileRel,
          expandedDirs: s.expandedDirs.filter((d) => !isGone(d)),
        };
      });
    }
    const dirs = new Set<string>();
    for (const rel of [
      ...(batch.added ?? []),
      ...(batch.removed ?? []),
      ...(batch.modified ?? []),
    ]) {
      dirs.add(parentDirOf(rel));
    }
    const loaded = new Set(['', ...Object.keys(get().childrenByDir)]);
    const toRefresh = Array.from(dirs).filter((d) => loaded.has(d));
    if (toRefresh.length === 0) return;
    await Promise.all(toRefresh.map((d) => get().refreshDir(d)));
  },

  getEntry: (relPath) => {
    const parent = parentDirOf(relPath);
    const list = get().childrenByDir[parent] ?? [];
    return list.find((e) => e.relPath === relPath);
  },
}));
