import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { ptBR } from '../../i18n/pt-BR';
import { setTransport } from '../../services/api';
import { SIDEBAR_DEFAULT, useUIStore } from '../../stores/uiStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import {
  createMockTransport,
  makeBootstrapPayload,
  makeDefaultSessions,
} from '../../test/mockTransport';

describe('Shell layout & keyboard navigation', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1440,
    });
    useWorkspaceStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useWorkspaceStore.getState().reset();
    setTransport(null);
  });

  it('toggles sidebar and right panel via shortcuts and resizes via keyboard separator', async () => {
    const user = userEvent.setup();
    const mock = createMockTransport({ bootstrap: makeBootstrapPayload() });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('welcome-view')).toBeInTheDocument());

    await user.click(screen.getByTestId('welcome-preview-workspace'));
    await waitFor(() => expect(screen.getByTestId('empty-workspace-view')).toBeInTheDocument());

    expect(screen.getByTestId('sidebar-panel')).toBeInTheDocument();
    expect(screen.getByTestId('right-panel')).toBeInTheDocument();

    // Switch panel tabs
    await user.click(screen.getByTestId('sidebar-tab-search'));
    await waitFor(() => expect(screen.getByText(ptBR.sidebar.searchEmptyTitle)).toBeVisible());
    await user.click(screen.getByTestId('sidebar-tab-tags'));
    await waitFor(() => expect(screen.getByText(ptBR.sidebar.tagsEmptyTitle)).toBeVisible());
    await user.click(screen.getByTestId('right-tab-backlinks'));
    await waitFor(() =>
      expect(screen.getByText(ptBR.rightPanel.backlinksEmptyTitle)).toBeVisible(),
    );

    // Resize left sidebar with ArrowRight / Home
    const leftSep = screen.getByRole('separator', { name: ptBR.sidebar.resizeLabel });
    act(() => {
      leftSep.focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(useUIStore.getState().sidebarWidth).toBe(SIDEBAR_DEFAULT + 16);
    await user.keyboard('{Home}');
    expect(useUIStore.getState().sidebarWidth).toBe(SIDEBAR_DEFAULT);

    // Toggle sidebar with Ctrl+\
    await user.keyboard('{Control>}\\{/Control}');
    await waitFor(() => expect(screen.queryByTestId('sidebar-panel')).not.toBeInTheDocument());
    await user.keyboard('{Control>}\\{/Control}');
    await waitFor(() => expect(screen.getByTestId('sidebar-panel')).toBeInTheDocument());

    // Toggle right panel with Ctrl+Shift+\
    await user.keyboard('{Control>}{Shift>}\\{/Shift}{/Control}');
    await waitFor(() => expect(screen.queryByTestId('right-panel')).not.toBeInTheDocument());
  });

  it('shows window controls only when capabilities.windowControls is true', async () => {
    const payload = makeBootstrapPayload();
    payload.capabilities.windowControls = true;
    const mock = createMockTransport({ bootstrap: payload });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('window-controls')).toBeInTheDocument());
  });

  it('debounces SessionService.SaveSessions by 500ms only when activeRootKey is set and flushes immediately', async () => {
    vi.useFakeTimers();
    const mock = createMockTransport({ bootstrap: makeBootstrapPayload() });
    setTransport(mock.transport);

    // Sem activeRootKey: nunca grava chave sintética.
    useWorkspaceStore.setState({ sessions: makeDefaultSessions(), activeRootKey: null });
    useWorkspaceStore.getState().scheduleSessionSave();
    await vi.advanceTimersByTimeAsync(600);
    expect(mock.calls.filter((c) => c.method === 'SaveSessions')).toHaveLength(0);

    // Com activeRootKey: coalesce por 500ms.
    useWorkspaceStore.setState({ activeRootKey: 'root-demo' });
    useUIStore.getState().setSidebarWidth(320);
    useWorkspaceStore.getState().scheduleSessionSave();
    useUIStore.getState().setSidebarPanel('search');
    useWorkspaceStore.getState().scheduleSessionSave();
    await vi.advanceTimersByTimeAsync(400);
    expect(mock.calls.filter((c) => c.method === 'SaveSessions')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(150);
    const saveCallsAfterDebounce = mock.calls.filter((c) => c.method === 'SaveSessions');
    expect(saveCallsAfterDebounce).toHaveLength(1);
    const saved = saveCallsAfterDebounce[0]?.params as {
      folders: Record<string, { sidebar: { width: number; panel: string } }>;
    };
    expect(saved.folders['root-demo']?.sidebar.width).toBe(320);
    expect(saved.folders['root-demo']?.sidebar.panel).toBe('search');

    // flushSessionSave grava imediatamente sem esperar 500ms.
    useUIStore.getState().setRightPanelWidth(340);
    useWorkspaceStore.getState().scheduleSessionSave();
    await useWorkspaceStore.getState().flushSessionSave();
    const saveCallsAfterFlush = mock.calls.filter((c) => c.method === 'SaveSessions');
    expect(saveCallsAfterFlush).toHaveLength(2);
    const flushed = saveCallsAfterFlush[1]?.params as {
      folders: Record<string, { rightPanel: { width: number } }>;
    };
    expect(flushed.folders['root-demo']?.rightPanel.width).toBe(340);
  });
});
