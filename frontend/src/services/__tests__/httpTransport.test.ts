import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSafeAssetUrl, HttpBackendTransport } from '../httpTransport';
import type { BackendEvent, ConnectionState } from '../transport';

class MockEventSource {
  static instances: MockEventSource[] = [];
  readyState = 1;
  onerror: ((ev: Event) => void) | null = null;
  closed = false;
  private listeners = new Map<string, Array<(ev: MessageEvent<string>) => void>>();

  constructor(public readonly url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (ev: MessageEvent<string>) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(cb);
    this.listeners.set(type, list);
  }

  emit(type: string, data = '{}'): void {
    const list = this.listeners.get(type) ?? [];
    for (const cb of list) {
      cb({ data } as MessageEvent<string>);
    }
  }

  triggerError(readyState = 0): void {
    this.readyState = readyState;
    this.onerror?.(new Event('error'));
  }

  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
}

describe('HttpBackendTransport', () => {
  afterEach(() => {
    MockEventSource.instances = [];
    document.cookie = 'tomo_csrf=; max-age=0; path=/';
    vi.useRealTimers();
  });

  it('envia X-Tomo-CSRF a partir do cookie tomo_csrf quando sem token explícito', async () => {
    document.cookie = 'tomo_csrf=csrf-abc-123; path=/';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, value: { version: '0.1.0' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const transport = new HttpBackendTransport({ fetchImpl: fetchMock });
    const res = await transport.invoke<{ version: string }>('AppService', 'Bootstrap');

    expect(res).toEqual({ ok: true, value: { version: '0.1.0' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/AppService/Bootstrap');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>)['X-Tomo-CSRF']).toBe('csrf-abc-123');
    expect((init.headers as Record<string, string>)['X-Tomo-Token']).toBeUndefined();
    transport.dispose();
  });

  it('envia X-Tomo-Token quando configurado explicitamente', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, value: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const transport = new HttpBackendTransport({ token: 'tok-xyz', fetchImpl: fetchMock });
    await transport.invoke('AppService', 'Ready');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['X-Tomo-Token']).toBe('tok-xyz');
    transport.dispose();
  });

  it('mapeia 403 e falha de rede para Result com erro tipado sem lançar exceção', async () => {
    const fetch403 = vi.fn().mockResolvedValue(new Response('forbidden\n', { status: 403 }));
    const t1 = new HttpBackendTransport({ fetchImpl: fetch403 });
    const r1 = await t1.invoke('AppService', 'Bootstrap');
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error.code).toBe('PERMISSION');
    }
    t1.dispose();

    const fetchErr = vi.fn().mockRejectedValue(new TypeError('network down'));
    const t2 = new HttpBackendTransport({ fetchImpl: fetchErr });
    const r2 = await t2.invoke('AppService', 'Bootstrap');
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error.code).toBe('IO');
    }
    t2.dispose();
  });

  it('processa SSE connected, eventos nomeados e reconexão com backoff limitado', () => {
    vi.useFakeTimers();
    const states: ConnectionState[] = [];
    const events: BackendEvent[] = [];

    const transport = new HttpBackendTransport({
      minReconnectMs: 500,
      maxReconnectMs: 1000,
      eventSourceFactory: (url) => new MockEventSource(url) as unknown as EventSource,
    });

    transport.onConnectionState((s) => states.push(s));
    transport.subscribe((e) => events.push(e));

    expect(MockEventSource.instances).toHaveLength(1);
    const first = MockEventSource.instances[0]!;
    expect(first.url).toBe('/api/events');

    first.emit('connected', '{}');
    expect(states).toContain('connected');

    first.emit(
      'app:systemThemeChanged',
      JSON.stringify({
        name: 'app:systemThemeChanged',
        payload: { colorScheme: 'dark', suggestedStyle: 'gtk' },
        generation: 2,
        timestamp: 123,
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.name).toBe('app:systemThemeChanged');
    expect(events[0]?.generation).toBe(2);

    // Quadro malformado é ignorado sem derrubar o stream
    first.emit('fs:changed', '{not-json');
    expect(events).toHaveLength(1);

    // CLOSED dispara reconexão com backoff exponencial
    first.triggerError(2);
    expect(states[states.length - 1]).toBe('reconnecting');
    expect(first.closed).toBe(true);

    vi.advanceTimersByTime(499);
    expect(MockEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(MockEventSource.instances).toHaveLength(2);

    transport.dispose();
    expect(MockEventSource.instances[1]?.closed).toBe(true);
  });

  it('codifica URLs de assets locais e rejeita traversal e caracteres perigosos', () => {
    expect(buildSafeAssetUrl('', 'raiz-1', 'imagens/foto com espaço.png', 'abc123')).toBe(
      '/assets/raiz-1/imagens/foto%20com%20espa%C3%A7o.png?rev=abc123',
    );
    expect(() => buildSafeAssetUrl('', '..', 'segredo.png')).toThrow();
    expect(() => buildSafeAssetUrl('', '.', 'segredo.png')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz-1', '/etc/passwd')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz-1', '../segredo.png')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz-1', 'a/./b.png')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz-1', 'a\\b.png')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz-1', 'C:evil.png')).toThrow();
    expect(() => buildSafeAssetUrl('', 'raiz/escape', 'a.png')).toThrow();
  });

  it('tolera cookie tomo_csrf malformado e envelope JSON inválido', async () => {
    document.cookie = 'tomo_csrf=%E0%A4%A; path=/';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: false, error: 'formato-errado' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const transport = new HttpBackendTransport({ fetchImpl: fetchMock });
    const res = await transport.invoke('AppService', 'Bootstrap');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('IO');
    }
    transport.dispose();
  });
});
