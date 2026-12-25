import { ptBR } from '../i18n/pt-BR';
import {
  BACKEND_EVENT_NAMES,
  type BackendEvent,
  type BackendEventName,
  type BackendTransport,
  type ConnectionState,
  type Result,
  type ServiceError,
} from './transport';

export interface HttpTransportOptions {
  baseUrl?: string;
  token?: string;
  csrfCookieName?: string;
  minReconnectMs?: number;
  maxReconnectMs?: number;
  fetchImpl?: typeof fetch;
  eventSourceFactory?: (url: string) => EventSource;
}

const DEFAULT_CSRF_COOKIE = 'tomo_csrf';
const DEFAULT_MIN_RECONNECT_MS = 500;
const DEFAULT_MAX_RECONNECT_MS = 5000;
const KNOWN_EVENT_SET = new Set<string>(BACKEND_EVENT_NAMES);

function readCookie(name: string): string {
  if (typeof document === 'undefined' || !document.cookie) {
    return '';
  }
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key === name) {
      try {
        return decodeURIComponent(trimmed.slice(eq + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

function isServiceResult<T>(value: unknown): value is Result<T> {
  if (typeof value !== 'object' || value === null || !('ok' in value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  if (rec.ok === true) {
    return 'value' in rec;
  }
  if (rec.ok === false) {
    const err = rec.error;
    if (typeof err !== 'object' || err === null) return false;
    const errRec = err as Record<string, unknown>;
    return typeof errRec.code === 'string' && typeof errRec.message === 'string';
  }
  return false;
}

function hasControlChars(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function buildSafeAssetUrl(
  baseUrl: string,
  rootKey: string,
  relPath: string,
  rev?: string,
): string {
  const rk = rootKey.trim();
  if (
    !rk ||
    rk === '.' ||
    rk === '..' ||
    rk.includes('/') ||
    rk.includes('\\') ||
    rk.includes(':') ||
    hasControlChars(rk)
  ) {
    throw new Error('Chave de raiz inválida para URL de asset.');
  }
  if (
    !relPath ||
    relPath.startsWith('/') ||
    relPath.includes('\\') ||
    relPath.includes(':') ||
    hasControlChars(relPath)
  ) {
    throw new Error('Caminho relativo inválido para URL de asset.');
  }
  const segments = relPath.split('/');
  const encodedSegments: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      throw new Error('Segmento inválido em caminho de asset.');
    }
    encodedSegments.push(encodeURIComponent(seg));
  }
  const prefix = baseUrl.replace(/\/+$/, '');
  const path = `${prefix}/assets/${encodeURIComponent(rk)}/${encodedSegments.join('/')}`;
  if (rev && rev.trim().length > 0) {
    return `${path}?rev=${encodeURIComponent(rev.trim())}`;
  }
  return path;
}

export class HttpBackendTransport implements BackendTransport {
  private readonly baseUrl: string;
  private readonly explicitToken: string;
  private readonly csrfCookieName: string;
  private readonly minReconnectMs: number;
  private readonly maxReconnectMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly eventSourceFactory: (url: string) => EventSource;
  private readonly hasCustomEventSourceFactory: boolean;

  private readonly eventListeners = new Set<(event: BackendEvent) => void>();
  private readonly stateListeners = new Set<(state: ConnectionState) => void>();
  private source: EventSource | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private disposed = false;
  private lastState: ConnectionState = 'reconnecting';

  constructor(options: HttpTransportOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.explicitToken = options.token?.trim() ?? '';
    this.csrfCookieName = options.csrfCookieName ?? DEFAULT_CSRF_COOKIE;
    this.minReconnectMs = options.minReconnectMs ?? DEFAULT_MIN_RECONNECT_MS;
    this.maxReconnectMs = options.maxReconnectMs ?? DEFAULT_MAX_RECONNECT_MS;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.hasCustomEventSourceFactory = Boolean(options.eventSourceFactory);
    this.eventSourceFactory = options.eventSourceFactory ?? ((url) => new EventSource(url));
  }

  async invoke<T>(
    service: string,
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Result<T>> {
    const url = `${this.baseUrl}/api/${encodeURIComponent(service)}/${encodeURIComponent(method)}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.explicitToken) {
      headers['X-Tomo-Token'] = this.explicitToken;
    } else {
      const csrf = readCookie(this.csrfCookieName);
      if (csrf) {
        headers['X-Tomo-CSRF'] = csrf;
      }
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(params),
      });
    } catch {
      return {
        ok: false,
        error: {
          code: 'IO',
          message: ptBR.errors.NETWORK,
        },
      };
    }

    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      // Non-JSON responses (e.g. plain-text 403) fall back to HTTP status mapping below.
    }

    if (isServiceResult<T>(json)) {
      return json;
    }

    const mappedError: ServiceError =
      response.status === 403
        ? { code: 'PERMISSION', message: ptBR.errors.FORBIDDEN }
        : response.status === 404
          ? { code: 'NOT_FOUND', message: ptBR.errors.NOT_FOUND }
          : response.status === 413
            ? { code: 'TOO_LARGE', message: ptBR.errors.TOO_LARGE }
            : response.status === 400
              ? { code: 'INVALID_ARGS', message: ptBR.errors.INVALID_ARGS }
              : { code: 'IO', message: ptBR.errors.UNKNOWN };

    return { ok: false, error: mappedError };
  }

  subscribe(listener: (event: BackendEvent) => void): () => void {
    this.eventListeners.add(listener);
    this.ensureConnected();
    return () => {
      this.eventListeners.delete(listener);
      this.disconnectIfIdle();
    };
  }

  onConnectionState(listener: (state: ConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.lastState);
    this.ensureConnected();
    return () => {
      this.stateListeners.delete(listener);
      this.disconnectIfIdle();
    };
  }

  getAssetUrl(rootKey: string, relPath: string, rev?: string): string {
    return buildSafeAssetUrl(this.baseUrl, rootKey, relPath, rev);
  }

  dispose(): void {
    this.disposed = true;
    this.closeStream();
    this.eventListeners.clear();
    this.stateListeners.clear();
  }

  private closeStream(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.source) {
      this.source.close();
      this.source = null;
    }
  }

  private disconnectIfIdle(): void {
    if (this.eventListeners.size === 0 && this.stateListeners.size === 0) {
      this.closeStream();
      this.lastState = 'reconnecting';
      this.reconnectAttempt = 0;
    }
  }

  private emitState(next: ConnectionState): void {
    if (this.lastState === next) return;
    this.lastState = next;
    for (const listener of [...this.stateListeners]) {
      listener(next);
    }
  }

  private emitEvent(event: BackendEvent): void {
    for (const listener of [...this.eventListeners]) {
      listener(event);
    }
  }

  private ensureConnected(): void {
    if (this.disposed || this.source !== null || this.reconnectTimer !== null) {
      return;
    }
    if (!this.hasCustomEventSourceFactory && typeof EventSource === 'undefined') {
      return;
    }

    const source = this.eventSourceFactory(`${this.baseUrl}/api/events`);
    this.source = source;

    source.addEventListener('connected', () => {
      if (this.disposed || this.source !== source) return;
      this.reconnectAttempt = 0;
      this.emitState('connected');
    });

    for (const eventName of BACKEND_EVENT_NAMES) {
      source.addEventListener(eventName, (raw) => {
        if (this.disposed || this.source !== source) return;
        const msg = raw as MessageEvent<string>;
        this.handleNamedEvent(eventName, msg.data);
      });
    }

    source.onerror = () => {
      if (this.disposed || this.source !== source) return;
      this.emitState('reconnecting');
      // Only create a manual backoff timer when EventSource gives up (CLOSED).
      if (source.readyState === 2) {
        source.close();
        this.source = null;
        this.scheduleReconnect();
      }
    };
  }

  private handleNamedEvent(eventName: BackendEventName, rawData: string): void {
    try {
      const parsed: unknown = JSON.parse(rawData);
      if (typeof parsed !== 'object' || parsed === null) {
        return;
      }
      const rec = parsed as Partial<BackendEvent>;
      const resolvedName: BackendEventName =
        typeof rec.name === 'string' && KNOWN_EVENT_SET.has(rec.name)
          ? (rec.name as BackendEventName)
          : eventName;
      const event: BackendEvent = {
        name: resolvedName,
        payload: rec.payload ?? null,
        generation: typeof rec.generation === 'number' ? rec.generation : 0,
        timestamp: typeof rec.timestamp === 'number' ? rec.timestamp : Date.now(),
      };
      this.emitEvent(event);
    } catch {
      // Malformed SSE frames are ignored safely without breaking the stream.
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delay = Math.min(this.minReconnectMs * 2 ** this.reconnectAttempt, this.maxReconnectMs);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureConnected();
    }, delay);
  }
}
