import { Component, inject } from '@angular/core';
import { ToastStore } from '../../core/ui/toast.store';

@Component({
  selector: 'app-toast-container',
  template: `
    <div class="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      @for (t of toastStore.toasts(); track t.id) {
        <div
          [class]="
            t.type === 'error'
              ? 'pointer-events-auto toast-animate alert-error shadow-[3px_3px_0px_#DC2626] flex items-start justify-between gap-3'
              : 'pointer-events-auto toast-animate alert-info shadow-[3px_3px_0px_#1E40AF] flex items-start justify-between gap-3'
          "
        >
          <span>{{ t.message }}</span>
          <button
            type="button"
            (click)="toastStore.dismiss(t.id)"
            class="font-mono text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Close notification"
          >
            ✕
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  readonly toastStore = inject(ToastStore);
}
