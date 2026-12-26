import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowUp,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import type { BrowseDirResult, BrowseEntry } from '../services/transport';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

export function FolderPickerDialog() {
  const mode = useUIStore((s) => s.folderPickerMode);
  const close = useUIStore((s) => s.closeFolderPicker);
  const openFolderPath = useWorkspaceStore((s) => s.openFolderPath);
  const openSingleFile = useWorkspaceStore((s) => s.openSingleFile);

  const [listing, setListing] = useState<BrowseDirResult | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const browseSeqRef = useRef(0);

  const browse = useCallback(async (target: string) => {
    const reqId = ++browseSeqRef.current;
    setLoading(true);
    setError(null);
    setSelectedFile(null);
    const res = await api.browseDirectory(target);
    if (reqId !== browseSeqRef.current) return;
    setLoading(false);
    if (!res.ok) {
      setError(formatServiceError(res.error));
      return;
    }
    setListing(res.value);
    setPathInput(res.value.currentAbs || '');
  }, []);

  useEffect(() => {
    if (!mode) return;
    const reqId = ++browseSeqRef.current;
    void (async () => {
      const res = await api.browseDirectory('');
      if (reqId !== browseSeqRef.current) return;
      if (!res.ok) {
        setError(formatServiceError(res.error));
        return;
      }
      setListing(res.value);
      setPathInput(res.value.currentAbs || '');
      setSelectedFile(null);
      setError(null);
    })();
    return () => {
      browseSeqRef.current += 1;
    };
  }, [mode]);

  const handleClose = useCallback(() => {
    browseSeqRef.current += 1;
    setListing(null);
    setPathInput('');
    setSelectedFile(null);
    setLoading(false);
    setError(null);
    close();
  }, [close]);

  const handleConfirm = async () => {
    if (!mode) return;
    if (mode === 'folder') {
      const target = (pathInput.trim() || listing?.currentAbs || '').trim();
      if (!target) return;
      handleClose();
      await openFolderPath(target);
      return;
    }
    if (selectedFile) {
      handleClose();
      await openSingleFile(selectedFile);
    }
  };

  const handleEntryClick = (entry: BrowseEntry) => {
    if (entry.isDir) {
      void browse(entry.absPath);
      return;
    }
    if (mode === 'file') {
      setSelectedFile(entry.absPath);
    }
  };

  const handleEntryDoubleClick = (entry: BrowseEntry) => {
    if (!entry.isDir && mode === 'file') {
      handleClose();
      void openSingleFile(entry.absPath);
    }
  };

  const isFolderMode = mode === 'folder';
  const isInitialLoading = mode !== null && listing === null && !error;

  return (
    <Dialog.Root open={mode !== null} onOpenChange={(open) => !open && handleClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="tomo-dialog-overlay" />
        <Dialog.Content
          className="tomo-dialog-content tomo-picker-dialog"
          data-testid="folder-picker-dialog"
        >
          <div className="tomo-dialog-header">
            <div>
              <Dialog.Title className="tomo-dialog-title">
                {isFolderMode ? ptBR.picker.folderTitle : ptBR.picker.fileTitle}
              </Dialog.Title>
              <Dialog.Description className="tomo-dialog-desc">
                {isFolderMode ? ptBR.picker.folderDesc : ptBR.picker.fileDesc}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="tomo-icon-btn" aria-label={ptBR.picker.cancel}>
                <X size={16} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="tomo-picker-toolbar">
            <button
              type="button"
              className="tomo-icon-btn"
              aria-label={ptBR.picker.home}
              title={ptBR.picker.home}
              disabled={!listing?.homeAbs}
              onClick={() => listing?.homeAbs && void browse(listing.homeAbs)}
            >
              <Home size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tomo-icon-btn"
              aria-label={ptBR.picker.up}
              title={ptBR.picker.up}
              disabled={!listing?.parentAbs}
              onClick={() => listing?.parentAbs && void browse(listing.parentAbs)}
            >
              {listing?.parentAbs === '::roots::' ? (
                <HardDrive size={15} aria-hidden="true" />
              ) : (
                <ArrowUp size={15} aria-hidden="true" />
              )}
            </button>
            <form
              className="tomo-picker-path-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (loading || isInitialLoading) return;
                void browse(pathInput.trim());
              }}
            >
              <input
                type="text"
                className="tomo-text-input"
                aria-label={ptBR.picker.pathLabel}
                placeholder={ptBR.picker.pathPlaceholder}
                value={pathInput}
                data-testid="picker-path-input"
                onChange={(e) => setPathInput(e.target.value)}
              />
              <button
                type="submit"
                className="tomo-button"
                data-testid="picker-go-btn"
                disabled={loading || isInitialLoading}
              >
                {ptBR.picker.go}
              </button>
            </form>
          </div>

          <div
            className="tomo-picker-body"
            role="listbox"
            aria-label={isFolderMode ? ptBR.picker.folderTitle : ptBR.picker.fileTitle}
          >
            {error ? (
              <div className="tomo-banner tomo-banner--danger" role="alert">
                <span>{error}</span>
              </div>
            ) : null}

            {loading ? (
              <p className="tomo-panel-empty-desc" style={{ padding: 'var(--tomo-space-4)' }}>
                {ptBR.picker.loading}
              </p>
            ) : null}

            {!loading && listing && listing.entries.length === 0 ? (
              <p className="tomo-panel-empty-desc" style={{ padding: 'var(--tomo-space-4)' }}>
                {ptBR.picker.emptyDir}
              </p>
            ) : null}

            {!loading &&
              listing?.entries.map((entry) => {
                const isSelected = !entry.isDir && selectedFile === entry.absPath;
                const disabled = !entry.isDir && isFolderMode;
                return (
                  <button
                    key={entry.absPath}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={disabled}
                    className={`tomo-picker-item${isSelected ? ' tomo-picker-item--selected' : ''}`}
                    data-testid={`picker-entry-${entry.name}`}
                    onClick={() => handleEntryClick(entry)}
                    onDoubleClick={() => handleEntryDoubleClick(entry)}
                  >
                    {entry.isDir ? (
                      <Folder size={15} aria-hidden="true" />
                    ) : entry.kind === 'image' ? (
                      <ImageIcon size={15} aria-hidden="true" />
                    ) : (
                      <FileText size={15} aria-hidden="true" />
                    )}
                    <span className="tomo-picker-name">{entry.name}</span>
                  </button>
                );
              })}
          </div>

          <div className="tomo-dialog-footer">
            <Dialog.Close asChild>
              <button type="button" className="tomo-button">
                {ptBR.picker.cancel}
              </button>
            </Dialog.Close>
            <button
              type="button"
              className="tomo-button tomo-button--primary"
              data-testid="picker-confirm-btn"
              disabled={isFolderMode ? !(pathInput.trim() || listing?.currentAbs) : !selectedFile}
              onClick={() => void handleConfirm()}
            >
              <FolderOpen size={14} aria-hidden="true" />
              <span>{isFolderMode ? ptBR.picker.selectFolder : ptBR.picker.selectFile}</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
