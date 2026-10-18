import { computed, Signal, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface StateLogEntry<T = unknown> {
  timestamp: string;
  store: string;
  action: string;
  prevState: T;
  nextState: T;
}

declare global {
  interface Window {
    __BARD_STATE__?: Record<string, unknown>;
    __BARD_HISTORY__?: StateLogEntry[];
  }
}

/**
 * Lightweight, zero-dependency Signal State Store with built-in DevTools / Console debugging.
 * Inspect live state anytime in browser DevTools via `window.__BARD_STATE__` and `window.__BARD_HISTORY__`.
 */
export abstract class SignalStore<T extends object> {
  private readonly stateSignal: ReturnType<typeof signal<T>>;
  readonly state: Signal<T>;

  protected constructor(
    private readonly storeName: string,
    private readonly initialState: T
  ) {
    this.stateSignal = signal<T>(initialState);
    this.state = this.stateSignal.asReadonly();
    this.registerDebugSnapshot(initialState);
  }

  protected select<K>(projector: (state: T) => K): Signal<K> {
    return computed(() => projector(this.stateSignal()));
  }

  protected patchState(
    partialOrUpdater: Partial<T> | ((state: T) => Partial<T>),
    actionName = 'Update State'
  ): void {
    const prevState = this.stateSignal();
    const patch =
      typeof partialOrUpdater === 'function' ? partialOrUpdater(prevState) : partialOrUpdater;
    const nextState = { ...prevState, ...patch };

    this.stateSignal.set(nextState);
    this.logTransition(actionName, prevState, patch, nextState);
  }

  protected resetState(actionName = 'Reset State'): void {
    const prevState = this.stateSignal();
    this.stateSignal.set(this.initialState);
    this.logTransition(actionName, prevState, this.initialState, this.initialState);
  }

  private registerDebugSnapshot(currentState: T): void {
    if (environment.production || typeof window === 'undefined') return;
    window.__BARD_STATE__ = window.__BARD_STATE__ ?? {};
    window.__BARD_HISTORY__ = window.__BARD_HISTORY__ ?? [];
    window.__BARD_STATE__[this.storeName] = currentState;
  }

  private logTransition(
    action: string,
    prevState: T,
    patch: Partial<T>,
    nextState: T
  ): void {
    if (environment.production || typeof window === 'undefined') return;

    this.registerDebugSnapshot(nextState);
    const entry: StateLogEntry<T> = {
      timestamp: new Date().toLocaleTimeString(),
      store: this.storeName,
      action,
      prevState,
      nextState,
    };
    window.__BARD_HISTORY__?.push(entry);

    console.groupCollapsed(`%c[${this.storeName}] %c${action}`, 'color: #1E40AF; font-weight: bold;', 'color: #18181B; font-weight: bold;');
    console.log('%cPrev:', 'color: #71717A; font-weight: bold;', prevState);
    console.log('%cPatch:', 'color: #D97706; font-weight: bold;', patch);
    console.log('%cNext:', 'color: #16A34A; font-weight: bold;', nextState);
    console.groupEnd();
  }
}
