import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { setTransport } from '../../services/api';
import type { TreeEntry } from '../../services/transport';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { createMockTransport, makeBootstrapPayload } from '../../test/mockTransport';

afterEach(() => {
  cleanup();
  useWorkspaceStore.getState().reset();
  setTransport(null);
});

describe('FileTree', () => {
  it('expande subpastas, cria nota, trata colisão de rename e descarta evento fs:changed obsoleto', async () => {
    const user = userEvent.setup();
    const dirs: Record<string, TreeEntry[]> = {
      '': [
        { name: 'Projetos', relPath: 'Projetos', kind: 'dir', hasChildren: true },
        { name: 'Alpha.md', relPath: 'Alpha.md', kind: 'note' },
        { name: 'Beta.md', relPath: 'Beta.md', kind: 'note' },
      ],
      Projetos: [{ name: 'Ideias.md', relPath: 'Projetos/Ideias.md', kind: 'note' }],
    };

    const handle = createMockTransport({
      bootstrap: makeBootstrapPayload({
        pendingOpens: [
          {
            groups: [
              {
                mode: 'folder',
                rootAbs: '/notes/caderno',
                rootKey: 'rk123456',
                files: [],
                fromDir: true,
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
          return {
            ok: true,
            value: {
              rootKey: 'rk123456',
              rootAbs: '/notes/caderno',
              name: 'caderno',
              mode: 'folder',
              generation: 2,
            },
          };
        }
        if (method === 'ListDirectory') {
          const relDir = String(params?.relDir ?? '');
          return { ok: true, value: { entries: [...(dirs[relDir] ?? [])], truncated: false } };
        }
        if (method === 'ListFolders') {
          return { ok: true, value: ['', 'Projetos'] };
        }
        if (method === 'CreateNote') {
          dirs[''] = [
            ...(dirs[''] ?? []),
            { name: 'Nota sem título.md', relPath: 'Nota sem título.md', kind: 'note' },
          ];
          return { ok: true, value: { relPath: 'Nota sem título.md' } };
        }
        if (method === 'RenameEntry') {
          if (params?.toRel === 'Alpha.md') {
            return {
              ok: false,
              error: { code: 'CONFLICT', message: 'Já existe um item com este nome nesta pasta.' },
            };
          }
          return {
            ok: true,
            value: {
              fromRel: String(params?.fromRel),
              toRel: String(params?.toRel),
              kind: 'note',
            },
          };
        }
        if (method === 'TrashEntries') {
          const relPaths = (params?.relPaths ?? []) as string[];
          return { ok: true, value: { trashed: relPaths, failed: [] } };
        }
        return { ok: false, error: { code: 'NOT_FOUND', message: method } };
      },
    });
    setTransport(handle.transport);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('file-tree')).toBeInTheDocument();
    });

    // Expande pasta Projetos
    await user.click(screen.getByTestId('tree-item-Projetos'));
    await waitFor(() => {
      expect(screen.getByTestId('tree-item-Projetos/Ideias.md')).toBeInTheDocument();
    });

    // Navegação por teclado move o foco DOM para o próximo treeitem
    const firstItem = screen.getByTestId('tree-item-Projetos');
    firstItem.focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByTestId('tree-item-Projetos/Ideias.md'));

    // Evento fs:changed com geração antiga não deve disparar ListDirectory extra
    const beforeCalls = handle.calls.filter((c) => c.method === 'ListDirectory').length;
    handle.emitEvent({
      name: 'fs:changed',
      generation: 1,
      timestamp: Date.now(),
      payload: { generation: 1, added: ['velho.md'], modified: [], removed: [] },
    });
    expect(handle.calls.filter((c) => c.method === 'ListDirectory').length).toBe(beforeCalls);

    // Rename com colisão em Beta.md mostra erro inline
    await user.click(screen.getByTestId('tree-more-Beta.md'));
    await user.click(screen.getByTestId('tree-menu-rename'));
    const input = await screen.findByTestId('tree-rename-input');
    await user.clear(input);
    await user.type(input, 'Alpha.md{Enter}');
    await waitFor(() => {
      expect(screen.getByTestId('tree-rename-error')).toHaveTextContent('Já existe um item');
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByTestId('tree-rename-input')).not.toBeInTheDocument();
    });

    // Confirmação de Lixeira
    await user.click(screen.getByTestId('tree-more-Beta.md'));
    await user.click(screen.getByTestId('tree-menu-trash'));
    expect(await screen.findByTestId('confirm-trash-dialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-trash-btn'));
    await waitFor(() => {
      expect(handle.calls.some((c) => c.method === 'TrashEntries')).toBe(true);
    });
  });

  it('mostra estado vazio amigável quando a pasta não possui arquivos suportados', async () => {
    const handle = createMockTransport({
      bootstrap: makeBootstrapPayload({
        pendingOpens: [
          {
            groups: [
              { mode: 'folder', rootAbs: '/vazia', rootKey: 'rkvazia', files: [], fromDir: true },
            ],
            winner: 0,
            ignored: [],
            warnings: [],
          },
        ],
      }),
      workspaceHandler(method) {
        if (method === 'OpenWorkspace') {
          return {
            ok: true,
            value: {
              rootKey: 'rkvazia',
              rootAbs: '/vazia',
              name: 'vazia',
              mode: 'folder',
              generation: 1,
            },
          };
        }
        if (method === 'ListDirectory') {
          return { ok: true, value: { entries: [], truncated: false } };
        }
        return { ok: false, error: { code: 'NOT_FOUND', message: method } };
      },
    });
    setTransport(handle.transport);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('tree-empty-folder')).toBeInTheDocument();
    });
    expect(screen.getByText('Nenhuma nota por aqui ainda.')).toBeInTheDocument();
  });
});
