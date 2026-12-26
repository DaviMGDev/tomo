import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Folder, FolderInput, X } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import { useTreeStore } from '../stores/treeStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

function parentDirOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? '' : relPath.slice(0, idx);
}

export function MoveFileDialog() {
  const fromRel = useUIStore((s) => s.moveFileRel);
  const close = useUIStore((s) => s.closeMoveDialog);
  const rootKey = useWorkspaceStore((s) => s.activeRootKey);
  const moveFile = useTreeStore((s) => s.moveFile);

  const [folders, setFolders] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const currentParent = fromRel ? parentDirOf(fromRel) : '';

  useEffect(() => {
    if (!fromRel || !rootKey) return;
    let cancelled = false;
    void (async () => {
      const res = await api.listFolders(rootKey);
      if (cancelled) return;
      if (!res.ok) {
        setError(formatServiceError(res.error));
        return;
      }
      setFolders(res.value ?? []);
      setSelected(null);
      setError(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [fromRel, rootKey]);

  const handleConfirm = async () => {
    if (!fromRel || selected === null) return;
    setMoving(true);
    const ok = await moveFile(fromRel, selected);
    setMoving(false);
    if (ok !== null) {
      close();
    }
  };

  return (
    <Dialog.Root open={fromRel !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="tomo-dialog-overlay" />
        <Dialog.Content
          className="tomo-dialog-content tomo-move-dialog"
          data-testid="move-file-dialog"
        >
          <div className="tomo-dialog-header">
            <div>
              <Dialog.Title className="tomo-dialog-title">{ptBR.moveDialog.title}</Dialog.Title>
              <Dialog.Description className="tomo-dialog-desc">
                {ptBR.moveDialog.description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="tomo-icon-btn" aria-label={ptBR.moveDialog.cancel}>
                <X size={16} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="tomo-picker-body" role="listbox" aria-label={ptBR.moveDialog.title}>
            {error ? (
              <div className="tomo-banner tomo-banner--danger" role="alert">
                <span>{error}</span>
              </div>
            ) : null}

            {folders.map((dirRel) => {
              const disabled = dirRel === currentParent;
              const isSelected = selected === dirRel;
              const label = dirRel === '' ? ptBR.moveDialog.rootLabel : dirRel;
              return (
                <button
                  key={dirRel || '__root__'}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={disabled}
                  className={`tomo-picker-item${isSelected ? ' tomo-picker-item--selected' : ''}`}
                  data-testid={`move-dest-${dirRel || 'root'}`}
                  onClick={() => setSelected(dirRel)}
                >
                  <Folder size={15} aria-hidden="true" />
                  <span className="tomo-picker-name">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="tomo-dialog-footer">
            <Dialog.Close asChild>
              <button type="button" className="tomo-button">
                {ptBR.moveDialog.cancel}
              </button>
            </Dialog.Close>
            <button
              type="button"
              className="tomo-button tomo-button--primary"
              data-testid="move-confirm-btn"
              disabled={selected === null || moving}
              onClick={() => void handleConfirm()}
            >
              <FolderInput size={14} aria-hidden="true" />
              <span>{moving ? ptBR.moveDialog.moving : ptBR.moveDialog.confirm}</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
