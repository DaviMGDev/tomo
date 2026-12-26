import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  SquareMinus,
  Trash2,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import type { TreeEntry } from '../services/transport';
import { useSettingsStore } from '../stores/settingsStore';
import { useToastsStore } from '../stores/toastsStore';
import { useTreeStore } from '../stores/treeStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

const ROW_HEIGHT = 28;
const VIRTUALIZE_THRESHOLD = 200;
const OVERSCAN = 12;

type FlatRow =
  | { kind: 'entry'; key: string; entry: TreeEntry; depth: number; expanded: boolean }
  | { kind: 'loading'; key: string; dirRel: string; depth: number }
  | { kind: 'error'; key: string; dirRel: string; depth: number; message: string }
  | { kind: 'truncated'; key: string; dirRel: string; depth: number };

function parentDirOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? '' : relPath.slice(0, idx);
}

function RenameInput({
  entry,
  error,
  onCommit,
  onCancel,
}: {
  entry: TreeEntry;
  error: string | null;
  onCommit: (nextName: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(entry.name);
  const submittedRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const dotIdx = entry.kind === 'dir' ? -1 : entry.name.lastIndexOf('.');
    const end = dotIdx > 0 ? dotIdx : entry.name.length;
    el.setSelectionRange(0, end);
  }, [entry.kind, entry.name]);

  const submit = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const ok = await onCommit(value);
    if (!ok) {
      submittedRef.current = false;
      inputRef.current?.focus();
    }
  };

  return (
    <div className="tomo-tree-rename-wrap" onClick={(e) => e.stopPropagation()}>
      <input
        ref={inputRef}
        type="text"
        className={`tomo-tree-rename-input${error ? ' tomo-tree-rename-input--error' : ''}`}
        aria-label={ptBR.tree.renameLabel}
        aria-invalid={error ? 'true' : undefined}
        value={value}
        data-testid="tree-rename-input"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            void submit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        onBlur={() => {
          if (!error) {
            void submit();
          }
        }}
      />
    </div>
  );
}

export function FileTree() {
  const rootKey = useWorkspaceStore((s) => s.activeRootKey);
  const workspaceName = useWorkspaceStore((s) => s.workspaceName);
  const closeWorkspace = useWorkspaceStore((s) => s.closeWorkspace);

  const childrenByDir = useTreeStore((s) => s.childrenByDir);
  const truncatedByDir = useTreeStore((s) => s.truncatedByDir);
  const loadingDirs = useTreeStore((s) => s.loadingDirs);
  const dirErrors = useTreeStore((s) => s.dirErrors);
  const expandedDirs = useTreeStore((s) => s.expandedDirs);
  const selectedRel = useTreeStore((s) => s.selectedRel);
  const activeFileRel = useTreeStore((s) => s.activeFileRel);
  const renamingRel = useTreeStore((s) => s.renamingRel);
  const renameError = useTreeStore((s) => s.renameError);

  const toggleDir = useTreeStore((s) => s.toggleDir);
  const expandDir = useTreeStore((s) => s.expandDir);
  const collapseDir = useTreeStore((s) => s.collapseDir);
  const collapseAll = useTreeStore((s) => s.collapseAll);
  const refreshLoadedDirs = useTreeStore((s) => s.refreshLoadedDirs);
  const loadDir = useTreeStore((s) => s.loadDir);
  const setSelectedRel = useTreeStore((s) => s.setSelectedRel);
  const setActiveFileRel = useTreeStore((s) => s.setActiveFileRel);
  const startRename = useTreeStore((s) => s.startRename);
  const cancelRename = useTreeStore((s) => s.cancelRename);
  const commitRename = useTreeStore((s) => s.commitRename);
  const createNote = useTreeStore((s) => s.createNote);
  const createFolder = useTreeStore((s) => s.createFolder);
  const trashEntries = useTreeStore((s) => s.trashEntries);

  const openFolderPicker = useUIStore((s) => s.openFolderPicker);
  const openMoveDialog = useUIStore((s) => s.openMoveDialog);
  const openTrashConfirm = useUIStore((s) => s.openTrashConfirm);
  const confirmDelete = useSettingsStore((s) => s.config.files.confirmDelete);
  const addToast = useToastsStore((s) => s.addToast);

  const [openMenuRel, setOpenMenuRel] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const pendingFocusRel = useRef<string | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h && h > 0) setViewportHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const expandedSet = useMemo(() => new Set(expandedDirs), [expandedDirs]);

  const rows = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    const walk = (dirRel: string, depth: number) => {
      const items = childrenByDir[dirRel];
      if (!items) {
        if (dirRel && loadingDirs[dirRel]) {
          out.push({ kind: 'loading', key: `__loading__:${dirRel}`, dirRel, depth });
        } else if (dirRel && dirErrors[dirRel]) {
          out.push({
            kind: 'error',
            key: `__error__:${dirRel}`,
            dirRel,
            depth,
            message: dirErrors[dirRel],
          });
        }
        return;
      }
      for (const entry of items) {
        const expanded = entry.kind === 'dir' && expandedSet.has(entry.relPath);
        out.push({ kind: 'entry', key: entry.relPath, entry, depth, expanded });
        if (expanded) {
          walk(entry.relPath, depth + 1);
        }
      }
      if (dirRel && truncatedByDir[dirRel]) {
        out.push({ kind: 'truncated', key: `__trunc__:${dirRel}`, dirRel, depth });
      }
    };
    walk('', 0);
    return out;
  }, [childrenByDir, dirErrors, expandedSet, loadingDirs, truncatedByDir]);

  const entryRows = useMemo(
    () => rows.filter((r): r is Extract<FlatRow, { kind: 'entry' }> => r.kind === 'entry'),
    [rows],
  );

  // Ensure exactly one visible treeitem is always reachable via Tab.
  const focusableRel = useMemo(() => {
    if (selectedRel && entryRows.some((r) => r.entry.relPath === selectedRel)) {
      return selectedRel;
    }
    return entryRows[0]?.entry.relPath ?? null;
  }, [entryRows, selectedRel]);

  useEffect(() => {
    const target = pendingFocusRel.current;
    if (!target) return;
    const node = rowRefs.current.get(target);
    if (node) {
      node.focus();
      node.scrollIntoView?.({ block: 'nearest' });
      pendingFocusRel.current = null;
    }
  });

  const focusEntry = useCallback(
    (relPath: string) => {
      setSelectedRel(relPath);
      const node = rowRefs.current.get(relPath);
      if (node) {
        node.focus();
        node.scrollIntoView?.({ block: 'nearest' });
      } else {
        pendingFocusRel.current = relPath;
      }
    },
    [setSelectedRel],
  );

  const virtualize = rows.length > VIRTUALIZE_THRESHOLD;
  const startIdx = virtualize ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN) : 0;
  const endIdx = virtualize
    ? Math.min(rows.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN)
    : rows.length;
  const visibleRows = virtualize ? rows.slice(startIdx, endIdx) : rows;
  const padTop = virtualize ? startIdx * ROW_HEIGHT : 0;
  const padBottom = virtualize ? Math.max(0, (rows.length - endIdx) * ROW_HEIGHT) : 0;

  const requestTrash = useCallback(
    (relPath: string) => {
      if (confirmDelete) {
        openTrashConfirm([relPath]);
      } else {
        void trashEntries([relPath]);
      }
    },
    [confirmDelete, openTrashConfirm, trashEntries],
  );

  const handleReveal = async (relPath: string) => {
    if (!rootKey) return;
    const res = await api.revealInFileManager(rootKey, relPath);
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
    } else {
      addToast({ variant: 'info', message: ptBR.toasts.folderOpened });
    }
  };

  const handleOpenDefault = async (relPath: string) => {
    if (!rootKey) return;
    const res = await api.openWithDefault(rootKey, relPath);
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
    } else {
      addToast({ variant: 'info', message: ptBR.toasts.defaultAppOpened });
    }
  };

  const handleRowKeyDown = (e: React.KeyboardEvent, row: Extract<FlatRow, { kind: 'entry' }>) => {
    if (renamingRel === row.entry.relPath) return;
    const eIdx = entryRows.findIndex((r) => r.entry.relPath === row.entry.relPath);
    if (eIdx === -1) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = entryRows[Math.min(entryRows.length - 1, eIdx + 1)];
      if (next) focusEntry(next.entry.relPath);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = entryRows[Math.max(0, eIdx - 1)];
      if (prev) focusEntry(prev.entry.relPath);
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = entryRows[0];
      if (first) focusEntry(first.entry.relPath);
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = entryRows[entryRows.length - 1];
      if (last) focusEntry(last.entry.relPath);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (row.entry.kind === 'dir') {
        if (!row.expanded) {
          void expandDir(row.entry.relPath);
        } else {
          const next = entryRows[eIdx + 1];
          if (next && parentDirOf(next.entry.relPath) === row.entry.relPath) {
            focusEntry(next.entry.relPath);
          }
        }
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (row.entry.kind === 'dir' && row.expanded) {
        collapseDir(row.entry.relPath);
      } else {
        const parent = parentDirOf(row.entry.relPath);
        if (parent) focusEntry(parent);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (row.entry.kind === 'dir') {
        void toggleDir(row.entry.relPath);
      } else {
        setActiveFileRel(row.entry.relPath);
      }
    } else if (e.key === 'F2') {
      e.preventDefault();
      startRename(row.entry.relPath);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      requestTrash(row.entry.relPath);
    } else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      e.preventDefault();
      setOpenMenuRel(row.entry.relPath);
    }
  };

  if (!rootKey) {
    return (
      <div className="tomo-panel-empty">
        <FolderOpen className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
        <p className="tomo-panel-empty-title">{ptBR.sidebar.filesEmptyTitle}</p>
        <p className="tomo-panel-empty-desc">{ptBR.sidebar.filesEmptyDesc}</p>
        <button
          type="button"
          className="tomo-button tomo-button--primary"
          data-testid="sidebar-open-folder-btn"
          onClick={() => openFolderPicker('folder')}
        >
          <FolderOpen size={14} aria-hidden="true" />
          <span>{ptBR.welcome.openFolder}</span>
        </button>
      </div>
    );
  }

  const rootLoading = Boolean(loadingDirs['']);
  const rootError = dirErrors[''];
  const rootLoaded = '' in childrenByDir;
  const rootTruncated = Boolean(truncatedByDir['']);

  return (
    <div className="tomo-tree-wrap" data-testid="file-tree-container">
      <div className="tomo-tree-header">
        <span className="tomo-tree-root-name" title={workspaceName ?? ''}>
          {workspaceName}
        </span>
        <div className="tomo-tree-header-actions">
          <button
            type="button"
            className="tomo-icon-btn"
            aria-label={ptBR.tree.newNote}
            title={ptBR.tree.newNote}
            data-testid="tree-new-note-btn"
            onClick={() => void createNote('')}
          >
            <FilePlus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tomo-icon-btn"
            aria-label={ptBR.tree.newFolder}
            title={ptBR.tree.newFolder}
            data-testid="tree-new-folder-btn"
            onClick={() => void createFolder('')}
          >
            <FolderPlus size={14} aria-hidden="true" />
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="tomo-icon-btn"
                aria-label={ptBR.tree.headerMenuLabel}
                data-testid="tree-header-menu-btn"
              >
                <MoreHorizontal size={14} aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="tomo-menu-content" align="end" sideOffset={4}>
                <DropdownMenu.Item className="tomo-menu-item" onSelect={() => void createNote('')}>
                  <span className="tomo-menu-item-label">
                    <FilePlus size={14} aria-hidden="true" />
                    <span>{ptBR.tree.newNote}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  onSelect={() => void createFolder('')}
                >
                  <span className="tomo-menu-item-label">
                    <FolderPlus size={14} aria-hidden="true" />
                    <span>{ptBR.tree.newFolder}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="tomo-menu-sep" />
                <DropdownMenu.Item className="tomo-menu-item" onSelect={collapseAll}>
                  <span className="tomo-menu-item-label">
                    <SquareMinus size={14} aria-hidden="true" />
                    <span>{ptBR.tree.collapseAll}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  onSelect={() => {
                    void refreshLoadedDirs().then(() => {
                      addToast({ variant: 'info', message: ptBR.toasts.treeRefreshed });
                    });
                  }}
                >
                  <span className="tomo-menu-item-label">
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>{ptBR.tree.refresh}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  onSelect={() => void handleReveal('')}
                >
                  <span className="tomo-menu-item-label">
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>{ptBR.tree.revealRoot}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="tomo-menu-sep" />
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  onSelect={() => openFolderPicker('folder')}
                >
                  <span className="tomo-menu-item-label">
                    <FolderOpen size={14} aria-hidden="true" />
                    <span>{ptBR.tree.switchFolder}</span>
                  </span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="tomo-menu-item"
                  onSelect={() => void closeWorkspace()}
                >
                  <span className="tomo-menu-item-label">
                    <X size={14} aria-hidden="true" />
                    <span>{ptBR.tree.closeFolder}</span>
                  </span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="tomo-tree-scroll"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        {renameError ? (
          <div className="tomo-tree-rename-error" role="alert" data-testid="tree-rename-error">
            {renameError}
          </div>
        ) : null}

        {rootError ? (
          <div className="tomo-tree-notice" role="alert" data-testid="tree-load-error">
            <span>{ptBR.tree.loadError}</span>
            <span>{rootError}</span>
            <button type="button" className="tomo-button" onClick={() => void loadDir('', true)}>
              <RefreshCw size={13} aria-hidden="true" />
              <span>{ptBR.tree.retry}</span>
            </button>
          </div>
        ) : null}

        {!rootLoaded && rootLoading ? (
          <div className="tomo-panel-empty">
            <p className="tomo-panel-empty-desc">{ptBR.tree.loading}</p>
          </div>
        ) : null}

        {rootLoaded && !rootError && rows.length === 0 ? (
          <div className="tomo-panel-empty" data-testid="tree-empty-folder">
            <FileText className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
            <p className="tomo-panel-empty-desc">{ptBR.tree.emptyFolder}</p>
            <button
              type="button"
              className="tomo-button tomo-button--primary"
              data-testid="tree-empty-create-note"
              onClick={() => void createNote('')}
            >
              <FilePlus size={14} aria-hidden="true" />
              <span>{ptBR.tree.emptyFolderAction}</span>
            </button>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <ul
            className="tomo-tree-list"
            role="tree"
            aria-label={ptBR.tree.ariaLabel}
            data-testid="file-tree"
            style={{ paddingTop: `${padTop}px`, paddingBottom: `${padBottom}px` }}
          >
            {visibleRows.map((row) => {
              const indentPx = 8 + row.depth * 16;
              if (row.kind === 'loading') {
                return (
                  <li
                    key={row.key}
                    role="none"
                    className="tomo-tree-row"
                    style={{ paddingInlineStart: `${indentPx + 20}px` }}
                  >
                    <span className="tomo-setting-hint">{ptBR.tree.loading}</span>
                  </li>
                );
              }
              if (row.kind === 'error') {
                return (
                  <li
                    key={row.key}
                    role="none"
                    className="tomo-tree-notice"
                    style={{ marginInlineStart: `${indentPx}px` }}
                  >
                    <span>{row.message}</span>
                    <button
                      type="button"
                      className="tomo-button"
                      onClick={() => void loadDir(row.dirRel, true)}
                    >
                      <RefreshCw size={12} aria-hidden="true" />
                      <span>{ptBR.tree.retry}</span>
                    </button>
                  </li>
                );
              }
              if (row.kind === 'truncated') {
                return (
                  <li
                    key={row.key}
                    role="none"
                    className="tomo-tree-notice"
                    style={{ marginInlineStart: `${indentPx}px` }}
                  >
                    <span>{ptBR.tree.truncatedNotice}</span>
                  </li>
                );
              }

              const isSelected = selectedRel === row.entry.relPath;
              const isFocusable = focusableRel === row.entry.relPath;
              const isActive = activeFileRel === row.entry.relPath;
              const isDir = row.entry.kind === 'dir';
              const isRenaming = renamingRel === row.entry.relPath;

              return (
                <li
                  key={row.key}
                  ref={(el) => {
                    if (el) {
                      rowRefs.current.set(row.entry.relPath, el);
                    } else {
                      rowRefs.current.delete(row.entry.relPath);
                    }
                  }}
                  role="treeitem"
                  aria-level={row.depth + 1}
                  aria-expanded={isDir ? row.expanded : undefined}
                  aria-selected={isSelected}
                  tabIndex={isFocusable ? 0 : -1}
                  className={[
                    'tomo-tree-row',
                    isDir ? 'tomo-tree-row--dir' : '',
                    isSelected ? 'tomo-tree-row--selected' : '',
                    isActive ? 'tomo-tree-row--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ paddingInlineStart: `${indentPx}px` }}
                  data-testid={`tree-item-${row.entry.relPath}`}
                  onClick={() => {
                    setSelectedRel(row.entry.relPath);
                    if (isDir) {
                      void toggleDir(row.entry.relPath);
                    } else {
                      setActiveFileRel(row.entry.relPath);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelectedRel(row.entry.relPath);
                    setOpenMenuRel(row.entry.relPath);
                  }}
                  onKeyDown={(e) => handleRowKeyDown(e, row)}
                >
                  {row.depth > 0 ? (
                    <span className="tomo-tree-guides" aria-hidden="true">
                      {Array.from({ length: row.depth }).map((_, lvl) => (
                        <span
                          key={lvl}
                          className="tomo-tree-guide"
                          style={{ insetInlineStart: `${15 + lvl * 16}px` }}
                        />
                      ))}
                    </span>
                  ) : null}

                  <span className="tomo-tree-chevron" aria-hidden="true">
                    {isDir ? (
                      row.expanded ? (
                        <ChevronDown size={13} />
                      ) : (
                        <ChevronRight size={13} />
                      )
                    ) : null}
                  </span>

                  {isDir ? (
                    row.expanded ? (
                      <FolderOpen size={15} className="tomo-tree-icon" aria-hidden="true" />
                    ) : (
                      <Folder size={15} className="tomo-tree-icon" aria-hidden="true" />
                    )
                  ) : row.entry.kind === 'image' ? (
                    <ImageIcon size={14} className="tomo-tree-icon" aria-hidden="true" />
                  ) : (
                    <FileText size={14} className="tomo-tree-icon" aria-hidden="true" />
                  )}

                  {isRenaming ? (
                    <RenameInput
                      entry={row.entry}
                      error={renameError}
                      onCommit={(nextName) => commitRename(row.entry.relPath, nextName)}
                      onCancel={cancelRename}
                    />
                  ) : (
                    <span className="tomo-tree-label" title={row.entry.relPath}>
                      {row.entry.name}
                    </span>
                  )}

                  {!isRenaming ? (
                    <DropdownMenu.Root
                      open={openMenuRel === row.entry.relPath}
                      onOpenChange={(open) => setOpenMenuRel(open ? row.entry.relPath : null)}
                    >
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          tabIndex={-1}
                          className="tomo-tree-more"
                          aria-label={`${ptBR.tree.moreActions}: ${row.entry.name}`}
                          data-testid={`tree-more-${row.entry.relPath}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRel(row.entry.relPath);
                          }}
                        >
                          <MoreHorizontal size={14} aria-hidden="true" />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          className="tomo-menu-content"
                          align="end"
                          sideOffset={2}
                          data-testid="tree-context-menu"
                        >
                          {isDir ? (
                            <>
                              <DropdownMenu.Item
                                className="tomo-menu-item"
                                onSelect={() => void createNote(row.entry.relPath)}
                              >
                                <span className="tomo-menu-item-label">
                                  <FilePlus size={14} aria-hidden="true" />
                                  <span>{ptBR.tree.newNoteHere}</span>
                                </span>
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                className="tomo-menu-item"
                                onSelect={() => void createFolder(row.entry.relPath)}
                              >
                                <span className="tomo-menu-item-label">
                                  <FolderPlus size={14} aria-hidden="true" />
                                  <span>{ptBR.tree.newFolderHere}</span>
                                </span>
                              </DropdownMenu.Item>
                              <DropdownMenu.Separator className="tomo-menu-sep" />
                            </>
                          ) : null}
                          <DropdownMenu.Item
                            className="tomo-menu-item"
                            data-testid="tree-menu-rename"
                            onSelect={() => startRename(row.entry.relPath)}
                          >
                            <span className="tomo-menu-item-label">
                              <Pencil size={14} aria-hidden="true" />
                              <span>{ptBR.tree.rename}</span>
                            </span>
                            <span className="tomo-kbd">F2</span>
                          </DropdownMenu.Item>
                          {!isDir ? (
                            <DropdownMenu.Item
                              className="tomo-menu-item"
                              data-testid="tree-menu-move"
                              onSelect={() => openMoveDialog(row.entry.relPath)}
                            >
                              <span className="tomo-menu-item-label">
                                <FolderInput size={14} aria-hidden="true" />
                                <span>{ptBR.tree.moveTo}</span>
                              </span>
                            </DropdownMenu.Item>
                          ) : null}
                          <DropdownMenu.Item
                            className="tomo-menu-item"
                            onSelect={() => void handleReveal(row.entry.relPath)}
                          >
                            <span className="tomo-menu-item-label">
                              <ExternalLink size={14} aria-hidden="true" />
                              <span>{ptBR.tree.reveal}</span>
                            </span>
                          </DropdownMenu.Item>
                          {!isDir ? (
                            <DropdownMenu.Item
                              className="tomo-menu-item"
                              onSelect={() => void handleOpenDefault(row.entry.relPath)}
                            >
                              <span className="tomo-menu-item-label">
                                <ExternalLink size={14} aria-hidden="true" />
                                <span>{ptBR.tree.openDefault}</span>
                              </span>
                            </DropdownMenu.Item>
                          ) : null}
                          <DropdownMenu.Separator className="tomo-menu-sep" />
                          <DropdownMenu.Item
                            className="tomo-menu-item tomo-menu-item--danger"
                            data-testid="tree-menu-trash"
                            onSelect={() => requestTrash(row.entry.relPath)}
                          >
                            <span className="tomo-menu-item-label">
                              <Trash2 size={14} aria-hidden="true" />
                              <span>{ptBR.tree.trash}</span>
                            </span>
                            <span className="tomo-kbd">Del</span>
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {rootTruncated ? (
          <div className="tomo-tree-notice" role="status">
            {ptBR.tree.truncatedNotice}
          </div>
        ) : null}
      </div>
    </div>
  );
}
