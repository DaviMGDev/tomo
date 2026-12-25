import { getTransport } from './api';
import type { BackendEvent, BackendEventName, ConnectionState } from './transport';

type EventHandler<T = unknown> = (event: BackendEvent<T>) => void;
type StateHandler = (state: ConnectionState) => void;

const handlers = new Map<BackendEventName, Set<EventHandler>>();
const stateHandlers = new Set<StateHandler>();

let activeGeneration = 0;
let unsubEvents: (() => void) | null = null;
let unsubState: (() => void) | null = null;
let boundTransport: ReturnType<typeof getTransport> | null = null;

export function initBackendEvents(): () => void {
  const transport = getTransport();
  if (boundTransport && boundTransport !== transport) {
    unsubEvents?.();
    unsubState?.();
    unsubEvents = null;
    unsubState = null;
    boundTransport = null;
  }
  if (!unsubEvents || !unsubState) {
    boundTransport = transport;
    unsubEvents = transport.subscribe((event) => {
      if (event.generation > 0 && event.generation < activeGeneration) {
        return;
      }
      const bucket = handlers.get(event.name);
      if (!bucket) return;
      for (const handler of [...bucket]) {
        handler(event);
      }
    });
    unsubState = transport.onConnectionState((state) => {
      for (const handler of [...stateHandlers]) {
        handler(state);
      }
    });
  }
  return () => {
    resetBackendEvents();
  };
}

export function onBackendEvent<T = unknown>(
  name: BackendEventName,
  handler: EventHandler<T>,
): () => void {
  let bucket = handlers.get(name);
  if (!bucket) {
    bucket = new Set();
    handlers.set(name, bucket);
  }
  const typed = handler as EventHandler;
  bucket.add(typed);
  return () => {
    bucket?.delete(typed);
  };
}

export function onConnectionStateChange(handler: StateHandler): () => void {
  stateHandlers.add(handler);
  return () => {
    stateHandlers.delete(handler);
  };
}

export function setActiveGeneration(generation: number): void {
  if (generation > activeGeneration) {
    activeGeneration = generation;
  }
}

export function resetBackendEvents(): void {
  unsubEvents?.();
  unsubEvents = null;
  unsubState?.();
  unsubState = null;
  boundTransport = null;
  handlers.clear();
  stateHandlers.clear();
  activeGeneration = 0;
}
