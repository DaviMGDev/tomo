import { afterEach, describe, expect, it, vi } from 'vitest';
import { setTransport } from '../api';
import {
  initBackendEvents,
  onBackendEvent,
  onConnectionStateChange,
  resetBackendEvents,
  setActiveGeneration,
} from '../events';
import type { BackendEvent, BackendTransport, ConnectionState } from '../transport';

function createStubTransport() {
  let eventCb: ((event: BackendEvent) => void) | null = null;
  let stateCb: ((state: ConnectionState) => void) | null = null;

  const transport: BackendTransport = {
    invoke: vi.fn(),
    subscribe(listener) {
      eventCb = listener;
      return () => {
        eventCb = null;
      };
    },
    onConnectionState(listener) {
      stateCb = listener;
      return () => {
        stateCb = null;
      };
    },
    getAssetUrl: () => '/assets/root/a.png',
    dispose: vi.fn(),
  };

  return {
    transport,
    emitEvent: (ev: BackendEvent) => eventCb?.(ev),
    emitState: (s: ConnectionState) => stateCb?.(s),
  };
}

describe('services/events', () => {
  afterEach(() => {
    resetBackendEvents();
    setTransport(null);
  });

  it('distribui eventos e descarta gerações obsoletas', () => {
    const stub = createStubTransport();
    setTransport(stub.transport);

    const received: BackendEvent[] = [];
    const states: ConnectionState[] = [];

    initBackendEvents();
    onBackendEvent('fs:changed', (ev) => received.push(ev));
    onConnectionStateChange((s) => states.push(s));

    setActiveGeneration(5);

    stub.emitEvent({
      name: 'fs:changed',
      payload: { added: ['old.md'] },
      generation: 4,
      timestamp: 1,
    });
    stub.emitEvent({
      name: 'fs:changed',
      payload: { added: ['new.md'] },
      generation: 5,
      timestamp: 2,
    });
    stub.emitEvent({
      name: 'fs:changed',
      payload: { added: ['global.md'] },
      generation: 0,
      timestamp: 3,
    });
    stub.emitState('connected');

    expect(received).toHaveLength(2);
    expect(received.map((e) => e.generation)).toEqual([5, 0]);
    expect(states).toEqual(['connected']);
  });
});
