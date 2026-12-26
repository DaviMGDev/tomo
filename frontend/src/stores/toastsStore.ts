import { create } from 'zustand';

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger';

export interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface AddToastInput {
  variant?: ToastVariant;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastsState {
  toasts: ToastItem[];
  addToast: (input: AddToastInput) => number;
  dismissToast: (id: number) => void;
  clearAll: () => void;
}

const MAX_TOASTS = 3;
const DEFAULT_DURATION_MS = 4000;

let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function clearTimer(id: number): void {
  const handle = timers.get(id);
  if (handle !== undefined) {
    clearTimeout(handle);
    timers.delete(id);
  }
}

export const useToastsStore = create<ToastsState>((set) => ({
  toasts: [],

  addToast: (input) => {
    const id = nextId++;
    const item: ToastItem = {
      id,
      variant: input.variant ?? 'info',
      message: input.message,
      actionLabel: input.actionLabel,
      onAction: input.onAction,
    };

    set((state) => {
      const next = [...state.toasts, item];
      while (next.length > MAX_TOASTS) {
        const dropped = next.shift();
        if (dropped) clearTimer(dropped.id);
      }
      return { toasts: next };
    });

    const duration = input.durationMs ?? DEFAULT_DURATION_MS;
    if (duration > 0) {
      const handle = setTimeout(() => {
        timers.delete(id);
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, duration);
      timers.set(id, handle);
    }

    return id;
  },

  dismissToast: (id) => {
    clearTimer(id);
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  clearAll: () => {
    for (const handle of timers.values()) {
      clearTimeout(handle);
    }
    timers.clear();
    set({ toasts: [] });
  },
}));
