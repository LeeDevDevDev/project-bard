import { Injectable } from '@angular/core';
import { SignalStore } from '../state/signal-store';

export type ToastType = 'info' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

export interface ToastState {
  toasts: ToastItem[];
}

@Injectable({
  providedIn: 'root',
})
export class ToastStore extends SignalStore<ToastState> {
  readonly toasts = this.select((s) => s.toasts);

  constructor() {
    super('ToastStore', { toasts: [] });
  }

  info(message: string, durationMs = 4000): void {
    this.push('info', message, durationMs);
  }

  error(message: string, durationMs = 5500): void {
    this.push('error', message, durationMs);
  }

  dismiss(id: string): void {
    this.patchState(
      (s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }),
      `Dismiss Toast (${id})`
    );
  }

  private push(type: ToastType, message: string, durationMs: number): void {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const item: ToastItem = { id, type, message };

    this.patchState((s) => ({ toasts: [...s.toasts, item] }), `Show ${type.toUpperCase()} Toast`);

    if (durationMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => this.dismiss(id), durationMs);
    }
  }
}
