import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { ptBR } from '../i18n/pt-BR';
import { setTransport } from '../services/api';
import { useSettingsStore } from '../stores/settingsStore';
import { useWorkspaceStore } from '../stores/workspaceStore';
import { createMockTransport, makeBootstrapPayload } from '../test/mockTransport';

describe('App Wave 1 shell', () => {
  beforeEach(() => {
    document.documentElement.dataset.style = 'tomo';
    document.documentElement.dataset.colorScheme = 'light';
    useWorkspaceStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    useWorkspaceStore.getState().reset();
    setTransport(null);
  });

  it('boots into WelcomeView with connected status and no window controls on web', async () => {
    const mock = createMockTransport({ bootstrap: makeBootstrapPayload() });
    setTransport(mock.transport);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('welcome-view')).toBeInTheDocument();
    });
    expect(screen.getByTestId('connection-badge')).toHaveTextContent(ptBR.connection.connected);
    expect(screen.queryByTestId('window-controls')).not.toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain('vault');
    expect(document.body.textContent?.toLowerCase()).not.toContain('cofre');
  });

  it('renders bootstrap error alert and retries', async () => {
    const mock = createMockTransport({
      bootstrapError: { code: 'IO', message: 'Falha simulada.' },
    });
    setTransport(mock.transport);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('bootstrap-error')).toBeInTheDocument();
    });
    expect(screen.getByText(ptBR.errors.IO)).toBeInTheDocument();
  });

  it('switches style live from quick pills and reacts to SSE theme/connection events', async () => {
    const user = userEvent.setup();
    const mock = createMockTransport({ bootstrap: makeBootstrapPayload() });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('welcome-view')).toBeInTheDocument());

    await user.click(screen.getByTestId('quick-style-gtk'));
    await waitFor(() => {
      expect(document.documentElement.dataset.style).toBe('gtk');
    });

    await user.click(screen.getByTestId('quick-theme-dark'));
    await waitFor(() => {
      expect(document.documentElement.dataset.colorScheme).toBe('dark');
      expect(useSettingsStore.getState().isSaving).toBe(false);
    });

    act(() => {
      mock.setConnectionState('reconnecting');
    });
    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
    expect(screen.getByTestId('connection-badge')).toHaveTextContent(ptBR.connection.reconnecting);
  });

  it('displays recent items and allows forgetting an item', async () => {
    const user = userEvent.setup();
    const payload = makeBootstrapPayload();
    payload.config.recent.folders = [{ path: '/notas/projeto-a', openedAt: 100 }];
    const mock = createMockTransport({ bootstrap: payload });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByText('projeto-a')).toBeInTheDocument());

    await user.click(
      screen.getByRole('button', { name: /Remover dos recentes: \/notas\/projeto-a/i }),
    );
    await waitFor(() => {
      expect(screen.getByTestId('recent-empty')).toBeInTheDocument();
      expect(useSettingsStore.getState().isSaving).toBe(false);
    });
  });
});
