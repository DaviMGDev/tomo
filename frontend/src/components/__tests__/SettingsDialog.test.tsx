import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { ptBR } from '../../i18n/pt-BR';
import { setTransport } from '../../services/api';
import { useSettingsStore } from '../../stores/settingsStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { createMockTransport, makeBootstrapPayload } from '../../test/mockTransport';

describe('SettingsDialog', () => {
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

  it('opens with Ctrl+, navigates all 5 sections, remembers last section, and confirms reset', async () => {
    const user = userEvent.setup();
    const payload = makeBootstrapPayload();
    payload.capabilities.defaultAppsSettings = false;
    const mock = createMockTransport({ bootstrap: payload });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('welcome-view')).toBeInTheDocument());

    await user.keyboard('{Control>},{/Control}');
    await waitFor(() => expect(screen.getByTestId('settings-dialog')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('settings-panel-appearance')).toBeVisible());

    // Switch style to Fluent and scheme to Dark
    await user.click(screen.getByTestId('settings-style-fluent'));
    await waitFor(() => expect(document.documentElement.dataset.style).toBe('fluent'));
    await user.click(screen.getByTestId('settings-theme-dark'));
    await waitFor(() => expect(document.documentElement.dataset.colorScheme).toBe('dark'));

    // Navigate Editor, Files, Shortcuts, About
    await user.click(screen.getByTestId('settings-nav-editor'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-editor')).toBeVisible());

    await user.click(screen.getByTestId('settings-nav-files'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-files')).toBeVisible());
    expect(
      screen.queryByRole('button', { name: ptBR.settings.files.defaultAppsButton }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByTestId('settings-nav-shortcuts'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-shortcuts')).toBeVisible());
    expect(screen.getByText('Quick switcher')).toBeVisible();

    await user.click(screen.getByTestId('settings-nav-about'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-about')).toBeVisible());
    expect(screen.getByText(ptBR.settings.about.runtimeWeb)).toBeVisible();

    // Close and reopen: remembers last section ('about')
    await user.click(screen.getByTestId('settings-done-btn'));
    await waitFor(() => expect(screen.queryByTestId('settings-dialog')).not.toBeInTheDocument());

    await user.click(screen.getByTestId('open-settings-btn'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-about')).toBeVisible());

    // Return to Appearance and reset defaults via confirmation dialog
    await user.click(screen.getByTestId('settings-nav-appearance'));
    await waitFor(() => expect(screen.getByTestId('settings-panel-appearance')).toBeVisible());
    await user.click(screen.getByTestId('settings-reset-btn'));
    await waitFor(() => expect(screen.getByTestId('reset-confirm-dialog')).toBeVisible());

    await user.click(screen.getByTestId('reset-confirm-btn'));
    await waitFor(() => {
      expect(document.documentElement.dataset.style).toBe('tomo');
      expect(screen.getByTestId('toast-success')).toHaveTextContent(ptBR.toasts.configResetSuccess);
      expect(useSettingsStore.getState().isSaving).toBe(false);
    });
  });

  it('shows default apps button only when capabilities.defaultAppsSettings is true', async () => {
    const user = userEvent.setup();
    const payload = makeBootstrapPayload();
    payload.capabilities.defaultAppsSettings = true;
    const mock = createMockTransport({ bootstrap: payload });
    setTransport(mock.transport);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('welcome-view')).toBeInTheDocument());

    await user.click(screen.getByTestId('open-settings-btn'));
    await waitFor(() => expect(screen.getByTestId('settings-dialog')).toBeInTheDocument());
    await user.click(screen.getByTestId('settings-nav-files'));
    await waitFor(() => {
      expect(screen.getByTestId('settings-panel-files')).toBeVisible();
      expect(useSettingsStore.getState().isSaving).toBe(false);
    });
    expect(
      screen.getByRole('button', { name: ptBR.settings.files.defaultAppsButton }),
    ).toBeVisible();
  });
});
