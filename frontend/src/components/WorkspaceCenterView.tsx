import {
  AlertTriangle,
  ExternalLink,
  FileText,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Info,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { getAssetUrl } from '../services/assets';
import { formatServiceError } from '../services/errors';
import { useToastsStore } from '../stores/toastsStore';
import { useTreeStore } from '../stores/treeStore';
import { useWorkspaceStore } from '../stores/workspaceStore';
import { EmptyWorkspaceView } from './EmptyWorkspaceView';

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'];

function isImagePath(p: string): boolean {
  const low = p.toLowerCase();
  return IMAGE_EXTS.some((ext) => low.endsWith(ext));
}

function baseName(p: string): string {
  const norm = p.replace(/\\/g, '/');
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export function WorkspaceCenterView() {
  const mode = useWorkspaceStore((s) => s.mode);
  const rootKey = useWorkspaceStore((s) => s.activeRootKey);
  const watcherWarning = useWorkspaceStore((s) => s.watcherWarning);
  const workspaceBanner = useWorkspaceStore((s) => s.workspaceBanner);
  const singleFiles = useWorkspaceStore((s) => s.singleFiles);
  const activeSingleFile = useWorkspaceStore((s) => s.activeSingleFile);
  const setActiveSingleFile = useWorkspaceStore((s) => s.setActiveSingleFile);
  const openParentOfSingleFile = useWorkspaceStore((s) => s.openParentOfSingleFile);
  const returnToWelcome = useWorkspaceStore((s) => s.returnToWelcome);
  const dismissBanner = useWorkspaceStore((s) => s.dismissBanner);

  const activeFileRel = useTreeStore((s) => s.activeFileRel);
  const addToast = useToastsStore((s) => s.addToast);

  const renderBanners = () => {
    if (!watcherWarning && !workspaceBanner) return null;
    return (
      <div className="tomo-workspace-banners">
        {watcherWarning ? (
          <div
            className="tomo-banner tomo-banner--warning"
            role="status"
            data-testid="watcher-warning"
          >
            <div className="tomo-banner-body">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{watcherWarning}</span>
            </div>
            <button
              type="button"
              className="tomo-icon-btn"
              aria-label={ptBR.toasts.dismiss}
              onClick={dismissBanner}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {workspaceBanner ? (
          <div
            className="tomo-banner tomo-banner--accent"
            role="status"
            data-testid="workspace-banner"
          >
            <div className="tomo-banner-body">
              <Info size={15} aria-hidden="true" />
              <span>{workspaceBanner}</span>
            </div>
            <button
              type="button"
              className="tomo-icon-btn"
              aria-label={ptBR.toasts.dismiss}
              onClick={dismissBanner}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  if (mode === 'single') {
    const active = activeSingleFile ?? singleFiles[0] ?? null;
    return (
      <>
        <div className="tomo-workspace-banners">
          <div
            className="tomo-banner tomo-banner--warning"
            role="status"
            data-testid="single-file-banner"
          >
            <div className="tomo-banner-body">
              <AlertTriangle size={16} aria-hidden="true" />
              <div className="tomo-banner-text">
                <strong>{ptBR.singleFile.bannerTitle}</strong>
                <span>{ptBR.singleFile.bannerDesc}</span>
              </div>
            </div>
            <div className="tomo-banner-actions">
              {active ? (
                <button
                  type="button"
                  className="tomo-button tomo-button--primary"
                  data-testid="open-parent-folder-btn"
                  onClick={() => void openParentOfSingleFile(active)}
                >
                  <FolderOpen size={14} aria-hidden="true" />
                  <span>{ptBR.singleFile.openParentBtn}</span>
                </button>
              ) : null}
              <button type="button" className="tomo-button" onClick={returnToWelcome}>
                <Home size={14} aria-hidden="true" />
                <span>{ptBR.singleFile.backToWelcome}</span>
              </button>
            </div>
          </div>
        </div>
        {renderBanners()}
        <div className="tomo-preview-stage" data-testid="single-file-view">
          <div className="tomo-preview-card">
            <div className="tomo-card-header">
              <h1 className="tomo-card-title">
                <FileText className="tomo-card-icon" size={18} aria-hidden="true" />
                <span>{active ? baseName(active) : ptBR.singleFile.noFileSelected}</span>
              </h1>
              <span className="tomo-badge tomo-badge--accent">{ptBR.singleFile.badge}</span>
            </div>
            {active ? (
              <p className="tomo-setting-hint" style={{ margin: 0 }}>
                {active}
              </p>
            ) : null}
            {singleFiles.length > 1 ? (
              <div className="tomo-single-chips">
                {singleFiles.map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`tomo-button${f === active ? ' tomo-button--primary' : ''}`}
                    onClick={() => setActiveSingleFile(f)}
                  >
                    {baseName(f)}
                  </button>
                ))}
              </div>
            ) : null}
            <p className="tomo-panel-empty-desc" style={{ margin: 0 }}>
              {ptBR.folderPreview.noteHint}
            </p>
          </div>
        </div>
      </>
    );
  }

  if (rootKey && activeFileRel) {
    const isImg = isImagePath(activeFileRel);
    const openDefault = async () => {
      const res = await api.openWithDefault(rootKey, activeFileRel);
      if (!res.ok) {
        addToast({ variant: 'warning', message: formatServiceError(res.error) });
      }
    };
    const reveal = async () => {
      const res = await api.revealInFileManager(rootKey, activeFileRel);
      if (!res.ok) {
        addToast({ variant: 'warning', message: formatServiceError(res.error) });
      }
    };

    return (
      <>
        {renderBanners()}
        <div
          className="tomo-preview-stage"
          data-testid={isImg ? 'image-preview-view' : 'file-preview-view'}
        >
          <div className="tomo-preview-card">
            <div className="tomo-card-header">
              <h1 className="tomo-card-title">
                {isImg ? (
                  <ImageIcon className="tomo-card-icon" size={18} aria-hidden="true" />
                ) : (
                  <FileText className="tomo-card-icon" size={18} aria-hidden="true" />
                )}
                <span>{baseName(activeFileRel)}</span>
              </h1>
              <span className="tomo-badge">{activeFileRel}</span>
            </div>

            {isImg ? (
              <>
                <div className="tomo-image-frame">
                  <img
                    src={getAssetUrl(rootKey, activeFileRel)}
                    alt={baseName(activeFileRel)}
                    data-testid="local-image-preview"
                  />
                </div>
                <p className="tomo-setting-hint" style={{ margin: 0 }}>
                  {ptBR.folderPreview.imageMetaHint}
                </p>
              </>
            ) : (
              <p className="tomo-panel-empty-desc" style={{ margin: 0 }}>
                {ptBR.folderPreview.noteHint}
              </p>
            )}

            <div className="tomo-welcome-actions">
              <button type="button" className="tomo-button" onClick={() => void reveal()}>
                <FolderOpen size={14} aria-hidden="true" />
                <span>{ptBR.folderPreview.reveal}</span>
              </button>
              <button type="button" className="tomo-button" onClick={() => void openDefault()}>
                <ExternalLink size={14} aria-hidden="true" />
                <span>{ptBR.folderPreview.openDefault}</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {renderBanners()}
      <EmptyWorkspaceView />
    </>
  );
}
