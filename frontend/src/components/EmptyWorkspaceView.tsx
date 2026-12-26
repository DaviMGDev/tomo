import { FilePlus, FileText, FolderOpen, Home } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { useToastsStore } from '../stores/toastsStore';
import { useTreeStore } from '../stores/treeStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

export function EmptyWorkspaceView() {
  const activeRootKey = useWorkspaceStore((s) => s.activeRootKey);
  const returnToWelcome = useWorkspaceStore((s) => s.returnToWelcome);
  const openFolderPicker = useUIStore((s) => s.openFolderPicker);
  const createNote = useTreeStore((s) => s.createNote);
  const addToast = useToastsStore((s) => s.addToast);

  return (
    <section
      className="tomo-empty-workspace"
      aria-labelledby="empty-workspace-title"
      data-testid="empty-workspace-view"
    >
      <div className="tomo-welcome-logo" aria-hidden="true">
        <FileText size={26} />
      </div>
      <h1 id="empty-workspace-title" className="tomo-settings-heading">
        {ptBR.emptyWorkspace.title}
      </h1>
      <p className="tomo-panel-empty-desc" style={{ maxWidth: '42ch' }}>
        {activeRootKey ? ptBR.emptyWorkspace.description : ptBR.emptyWorkspace.noFolderDesc}
      </p>
      <div className="tomo-welcome-actions" style={{ justifyContent: 'center' }}>
        <button
          type="button"
          className="tomo-button tomo-button--primary"
          data-testid="empty-new-note-btn"
          onClick={() => {
            if (!activeRootKey) {
              addToast({ variant: 'info', message: ptBR.titlebar.newNoteUnavailable });
              return;
            }
            void createNote('');
          }}
        >
          <FilePlus size={15} aria-hidden="true" />
          <span>{ptBR.emptyWorkspace.newNote}</span>
        </button>
        <button
          type="button"
          className="tomo-button"
          data-testid="empty-open-folder-btn"
          onClick={() => openFolderPicker('folder')}
        >
          <FolderOpen size={15} aria-hidden="true" />
          <span>{ptBR.emptyWorkspace.openFolder}</span>
        </button>
        <button
          type="button"
          className="tomo-button"
          data-testid="back-to-welcome-btn"
          onClick={returnToWelcome}
        >
          <Home size={15} aria-hidden="true" />
          <span>{ptBR.emptyWorkspace.backToWelcome}</span>
        </button>
      </div>
    </section>
  );
}
