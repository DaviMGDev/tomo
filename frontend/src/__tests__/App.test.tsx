import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setTransport } from '../services/api';
import type {
  BackendEvent,
  BackendTransport,
  BootstrapPayload,
  ConnectionState,
  Result,
} from '../services/transport';
import { useAppStore } from '../stores/appStore';

const SAMPLE_BOOTSTRAP: BootstrapPayload = {
  version: '0.1.0-dev',
  runtime: 'web',
  capabilities: {
    windowControls: false,
    nativeDialogs: false,
    singleInstance: false,
    defaultAppsSettings: false,
    supportsMica: false,
  },
  systemTheme: {
    colorScheme: 'light',
    suggestedStyle: 'tomo',
  },
  paths: {
    dataDir: '/tmp/tomo-config',
    cacheDir: '/tmp/tomo-cache',
    logsDir: '/tmp/tomo-config/logs',
    backupsDir: '/tmp/tomo-config/backups/conflicts',
    indexDir: '/tmp/tomo-cache/index',
  },
  pendingOpens: [],
  build: {
    name: 'Tomo',
    version: '0.1.0-dev',
    commit: 'abc123',
    buildDate: '2026-12-25',
    runtimeMode: 'web',
    platform: 'linux/amd64',
    license: 'Indefinida (D-02)',
  },
};

function createFakeTransport(opts?: {
  bootstrapResult?: Result<BootstrapPayload>;
  initialState?: ConnectionState;
}) {
  let stateCb: ((s: ConnectionState) => void) | null = null;
  let eventCb: ((e: BackendEvent) => void) | null = null;

  const invoke = vi.fn(async (service: string, method: string) => {
    if (service === 'AppService' && method === 'Bootstrap') {
      return opts?.bootstrapResult ?? { ok: true, value: SAMPLE_BOOTSTRAP };
    }
    if (service === 'AppService' && method === 'Ready') {
      return { ok: true, value: {} };
    }
    if (service === 'AppService' && method === 'GetSystemTheme') {
      return { ok: true, value: { colorScheme: 'dark', suggestedStyle: 'gtk' } };
    }
    return { ok: false, error: { code: 'NOT_FOUND', message: 'not found' } };
  });

  const transport: BackendTransport = {
    invoke: invoke as BackendTransport['invoke'],
    subscribe(listener) {
      eventCb = listener;
      return () => {
        eventCb = null;
      };
    },
    onConnectionState(listener) {
      stateCb = listener;
      listener(opts?.initialState ?? 'connected');
      return () => {
        stateCb = null;
      };
    },
    getAssetUrl: () => '/assets/r/a.png',
    dispose: vi.fn(),
  };

  return {
    transport,
    invoke,
    emitState: (s: ConnectionState) => stateCb?.(s),
    emitEvent: (e: BackendEvent) => eventCb?.(e),
  };
}

describe('App', () => {
  afterEach(() => {
    cleanup();
    act(() => {
      useAppStore.getState().reset();
    });
    setTransport(null);
    document.documentElement.dataset.colorScheme = 'light';
    document.documentElement.dataset.style = 'tomo';
  });

  it('carrega Bootstrap, sinaliza Ready, exibe SSE conectado e alterna claro/escuro', async () => {
    const user = userEvent.setup();
    const fake = createFakeTransport();
    setTransport(fake.transport);

    render(<App />);

    expect(await screen.findByText('Navegador (servidor local)')).toBeInTheDocument();
    expect(screen.getAllByText('Conectado').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('/tmp/tomo-config')).toBeInTheDocument();
    expect(screen.getByText('linux/amd64')).toBeInTheDocument();

    await waitFor(() => {
      expect(fake.invoke).toHaveBeenCalledWith('AppService', 'Ready');
    });

    const toggle = screen.getByRole('button', { name: 'Ativar modo escuro' });
    await user.click(toggle);
    expect(document.documentElement.dataset.colorScheme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Ativar modo claro' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Atualizar tema do sistema' }));
    await waitFor(() => {
      expect(screen.getByText('GTK (Adwaita)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Atualizar tema do sistema' })).toBeEnabled();
    });
  });

  it('exibe alerta acessível e permite tentar novamente quando Bootstrap falha', async () => {
    const user = userEvent.setup();
    const fake = createFakeTransport({
      bootstrapResult: {
        ok: false,
        error: { code: 'PERMISSION', message: 'forbidden' },
      },
    });
    setTransport(fake.transport);

    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível concluir o bootstrap');

    fake.invoke.mockImplementationOnce(async () => ({ ok: true, value: SAMPLE_BOOTSTRAP }));
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Navegador (servidor local)')).toBeInTheDocument();
  });
});
