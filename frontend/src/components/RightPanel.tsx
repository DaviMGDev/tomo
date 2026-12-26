import * as Tabs from '@radix-ui/react-tabs';
import { Link2, ListTree } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import type { RightPanelTab } from '../services/transport';
import { useUIStore } from '../stores/uiStore';
import { ErrorBoundary } from './ErrorBoundary';

export function RightPanel() {
  const rightPanelWidth = useUIStore((s) => s.rightPanelWidth);
  const rightPanelTab = useUIStore((s) => s.rightPanelTab);
  const setRightPanelTab = useUIStore((s) => s.setRightPanelTab);

  return (
    <aside
      className="tomo-panel"
      style={{ inlineSize: `${rightPanelWidth}px` }}
      aria-label={ptBR.rightPanel.ariaLabel}
      data-testid="right-panel"
    >
      <ErrorBoundary label={ptBR.rightPanel.ariaLabel}>
        <Tabs.Root
          value={rightPanelTab}
          onValueChange={(val) => setRightPanelTab(val as RightPanelTab)}
          style={{ display: 'flex', flexDirection: 'column', minBlockSize: 0, flex: 1 }}
        >
          <div className="tomo-panel-header">
            <Tabs.List className="tomo-panel-tabs" aria-label={ptBR.rightPanel.tabsLabel}>
              <Tabs.Trigger
                value="outline"
                className="tomo-panel-tab"
                data-testid="right-tab-outline"
              >
                <ListTree size={13} aria-hidden="true" />
                <span>{ptBR.rightPanel.outline}</span>
              </Tabs.Trigger>
              <Tabs.Trigger
                value="backlinks"
                className="tomo-panel-tab"
                data-testid="right-tab-backlinks"
              >
                <Link2 size={13} aria-hidden="true" />
                <span>{ptBR.rightPanel.backlinks}</span>
              </Tabs.Trigger>
            </Tabs.List>
          </div>

          <div className="tomo-panel-body">
            <Tabs.Content value="outline">
              <div className="tomo-panel-empty">
                <ListTree className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
                <p className="tomo-panel-empty-title">{ptBR.rightPanel.outlineEmptyTitle}</p>
                <p className="tomo-panel-empty-desc">{ptBR.rightPanel.outlineEmptyDesc}</p>
              </div>
            </Tabs.Content>
            <Tabs.Content value="backlinks">
              <div className="tomo-panel-empty">
                <Link2 className="tomo-panel-empty-icon" size={18} aria-hidden="true" />
                <p className="tomo-panel-empty-title">{ptBR.rightPanel.backlinksEmptyTitle}</p>
                <p className="tomo-panel-empty-desc">{ptBR.rightPanel.backlinksEmptyDesc}</p>
              </div>
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </ErrorBoundary>
    </aside>
  );
}
