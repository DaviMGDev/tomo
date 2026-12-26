import * as Dialog from '@radix-ui/react-dialog';
import { Trash2 } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { useTreeStore } from '../stores/treeStore';
import { useUIStore } from '../stores/uiStore';

export function ConfirmTrashDialog() {
  const targets = useUIStore((s) => s.trashTargetRels);
  const close = useUIStore((s) => s.closeTrashConfirm);
  const trashEntries = useTreeStore((s) => s.trashEntries);

  const isMulti = (targets?.length ?? 0) > 1;

  const handleConfirm = async () => {
    if (!targets || targets.length === 0) return;
    const copy = [...targets];
    close();
    await trashEntries(copy);
  };

  return (
    <Dialog.Root open={targets !== null && targets.length > 0} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="tomo-dialog-overlay" />
        <Dialog.Content
          className="tomo-dialog-content tomo-dialog-content--compact"
          data-testid="confirm-trash-dialog"
        >
          <Dialog.Title className="tomo-dialog-title">
            {isMulti ? ptBR.trashDialog.titleMulti : ptBR.trashDialog.titleSingle}
          </Dialog.Title>
          <Dialog.Description className="tomo-dialog-desc">
            {isMulti ? ptBR.trashDialog.descriptionMulti : ptBR.trashDialog.descriptionSingle}
          </Dialog.Description>
          {targets && targets.length > 0 ? (
            <p
              className="tomo-setting-hint"
              style={{ margin: 0, wordBreak: 'break-word', fontWeight: 500 }}
            >
              {targets.join(', ')}
            </p>
          ) : null}
          <div className="tomo-dialog-footer tomo-dialog-footer--compact">
            <Dialog.Close asChild>
              <button type="button" className="tomo-button">
                {ptBR.trashDialog.cancel}
              </button>
            </Dialog.Close>
            <button
              type="button"
              className="tomo-button tomo-button--danger"
              data-testid="confirm-trash-btn"
              onClick={() => void handleConfirm()}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{ptBR.trashDialog.confirm}</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
