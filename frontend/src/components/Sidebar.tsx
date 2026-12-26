import * as Tabs from '@radix-ui/react-tabs';
import { FolderTree, Search, Tag } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import type { SidebarPanel } from '../services/transport';
import { useUIStore } from '../stores/uiStore';
import { ErrorBoundary } from './ErrorBoundary';

export function Sidebar() {
  const sidebarWidth = useUIStore((s) => s.sidebarWidth);
  const sidebarPanel = useUIStore((s) => s.sidebarPanel);
  const setSidebarPanel = useUIStore((s) => s.setSidebarPanel);

  return (
    <aside
      className="tomo-panel"
      style={{ inlineSize: `${sidebarWidth}px` }}
      aria-label={ptBR.sidebar.ariaLabel}
      data-testid="sidebar-panel"
    >
      <ErrorBoundary label={ptBR.sidebar.ariaLabel}>
        <Tabs.Root
          value={sidebarPanel}
          onValueChange={(val) => setSidebarPanel(val as SidebarPanel)}
          style={{ display: 'flex', flexDirection: 'column', minBlockSize: 0, flex: 1 }}
        >
          <div className="tomo-panel-header">
            <Tabs.List className="tomo-panel-tabs" aria-label={ptBR.sidebar.tabsLabel}>
              <Tabs.Trigger
                value="files"
                className="tomo-panel-tab"
                data-testid="sidebar-tab-files"
              >
                <FolderTree size={13} aria-hidden="true" />
                <span>{ptBR.sidebar.files}</span>
              </Tabs.Trigger>
              <Tabs.Trigger
                value="search"
                className="tomo-panel-tab"
                data-testid="sidebar-tab-search"
              >
                <Search size={13} aria-hidden="true" />
                <span>{ptBR.sidebar.search}</span>
              </Tabs.Trigger>
              <Tabs.Trigger value="tags" className="tomo-panel-tab" data-testid="sidebar-tab-tags">
                <Tag size={13} aria-hidden="true" />
                <span>{ptBR.sidebar.tags}</span>
              </Tabs.Trigger>
            </Tabs.List>
          </div>

          <div className="tomo-panel-body">
            <Tabs.Content value="files">
              <div className="tomo-panel-empty">
                <FolderTree className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
                <p className="tomo-panel-empty-title">{ptBR.sidebar.filesEmptyTitle}</p>
                <p className="tomo-panel-empty-desc">{ptBR.sidebar.filesEmptyDesc}</p>
              </div>
            </Tabs.Content>
            <Tabs.Content value="search">
              <div className="tomo-panel-empty">
                <Search className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
                <p className="tomo-panel-empty-title">{ptBR.sidebar.searchEmptyTitle}</p>
                <p className="tomo-panel-empty-desc">{ptBR.sidebar.searchEmptyDesc}</p>
              </div>
            </Tabs.Content>
            <Tabs.Content value="tags">
              <div className="tomo-panel-empty">
                <Tag className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
                <p className="tomo-panel-empty-title">{ptBR.sidebar.tagsEmptyTitle}</p>
                <p className="tomo-panel-empty-desc">{ptBR.sidebar.tagsEmptyDesc}</p>
              </div>
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </ErrorBoundary>
    </aside>
  );
}
