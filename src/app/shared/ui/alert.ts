import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-alert',
  template: `
    @if (message(); as msg) {
      <div
        [class]="type() === 'error' ? 'alert-error flex items-start justify-between gap-3' : 'alert-info flex items-start justify-between gap-3'"
        role="alert"
      >
        <span>{{ msg }}</span>
        @if (dismissible()) {
          <button
            type="button"
            (click)="dismissed.emit()"
            class="font-mono text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            ✕
          </button>
        }
      </div>
    }
  `,
})
export class AlertComponent {
  readonly type = input<'error' | 'info'>('info');
  readonly message = input<string | null | undefined>(null);
  readonly dismissible = input<boolean>(false);
  readonly dismissed = output<void>();
}
