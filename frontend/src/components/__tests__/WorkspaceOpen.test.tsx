import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { setTransport } from '../../services/api';
import { DEFAULT_CONFIG } from '../../stores/settingsStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { createMockTransport, makeBootstrapPayload } from '../../test/mockTransport';

afterEach(() => {
  cleanup();
  useWorkspaceStore.getState().reset();
  setTransport(null);
});

describe('WorkspaceOpen', () => {
  it('abre modo arquivo único ocultando painéis e permite abrir pasta da nota', async () => {
    const user = userEvent.setup();
    const handle = createMockTransport({
      bootstrap: makeBootstrapPayload({
        pendingOpens: [
          {
            groups: [
              {
                mode: 'single',
                rootAbs: '',
                rootKey: '',
                files: ['/home/user/nota-solta.md'],
                fromDir: false,
              },
            ],
            winner: 0,
            ignored: [],
            warnings: [],
          },
        ],
      }),
      workspaceHandler(method, params) {
        if (method === 'OpenWorkspace') {
          if (params?.mode === 'single') {
            return {
              ok: true,
              value: { rootKey: '', rootAbs: '', name: '', mode: 'single', generation: 1 },
            };
          }
          return {
            ok: true,
            value: {
              rootKey: 'rkhomeuser',
              rootAbs: '/home/user',
              name: 'user',
              mode: 'folder',
              generation: 2,
            },
          };
        }
        if (method === 'ListDirectory') {
          return {
            ok: true,
            value: {
              entries: [{ name: 'nota-solta.md', relPath: 'nota-solta.md', kind: 'note' }],
              truncated: false,
            },
          };
        }
        return { ok: false, error: { code: 'NOT_FOUND', message: method } };
      },
    });
    setTransport(handle.transport);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('single-file-banner')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('sidebar-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('right-panel')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('open-parent-folder-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('sidebar-panel')).toBeInTheDocument();
      expect(screen.getByTestId('tree-item-nota-solta.md')).toBeInTheDocument();
    });
  });

  it('mostra banner com Esquecer quando pasta recente da sessão não existe mais', async () => {
    const user = userEvent.setup();
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.files.restoreSession = true;
    cfg.recent.folders = [{ path: '/nao/existe/mais', openedAt: 100 }];

    const handle = createMockTransport({
      bootstrap: makeBootstrapPayload({ config: cfg }),
      workspaceHandler(method) {
        if (method === 'PlanOpen') {
          return {
            ok: true,
            value: {
              groups: [],
              winner: -1,
              ignored: [{ path: '/nao/existe/mais', reason: 'caminho não encontrado' }],
              warnings: ['Não foi possível abrir /nao/existe/mais: caminho não encontrado.'],
            },
          };
        }
        return { ok: false, error: { code: 'NOT_FOUND', message: method } };
      },
    });
    setTransport(handle.transport);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('welcome-view')).toBeInTheDocument();
      expect(screen.getByTestId('welcome-error-banner')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('welcome-error-forget-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('welcome-error-banner')).not.toBeInTheDocument();
    });
    expect(handle.getConfig().recent.folders).toHaveLength(0);
  });
});
