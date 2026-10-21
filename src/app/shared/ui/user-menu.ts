import { Component, ElementRef, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { WorldStore } from '../../features/worlds/world.store';
import { IconComponent } from './icon';

@Component({
  selector: 'app-user-menu',
  imports: [IconComponent],
  host: {
    class: 'relative inline-flex items-center gap-2.5 text-left z-30',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeMenu()',
  },
  template: `
    <!-- Top Bar Notifications Button (Matched height & proportions with peer buttons; works reliably on mobile & desktop) -->
    <button
      type="button"
      (click)="goToNotifications($event)"
      [class]="
        worldStore.unreadNotificationsCount() > 0 || worldStore.totalPendingInvitesCount() > 0
          ? 'btn-secondary !bg-[#F59E0B] hover:!bg-[#F59E0B]/90 !text-[#18181B] shadow-[2px_2px_0px_#18181B] cursor-pointer relative touch-manipulation'
          : isOnNotificationsPage()
            ? 'btn-secondary !bg-[#EAE4DC] shadow-[2px_2px_0px_#18181B] cursor-pointer relative touch-manipulation'
            : 'btn-secondary cursor-pointer relative touch-manipulation'
      "
      title="Notifications &amp; World Invitations"
      aria-label="Open Notifications"
    >
      <app-icon name="bell" [size]="14" />
      <span class="hidden sm:inline">Notifications</span>
      @if (worldStore.unreadNotificationsCount() > 0) {
        <span
          class="px-1.5 py-0.5 leading-none bg-[#18181B] text-[#FAF8F5] font-mono text-[10px] font-bold pointer-events-none"
        >
          {{ worldStore.unreadNotificationsCount() }}
        </span>
      } @else if (worldStore.totalPendingInvitesCount() > 0) {
        <span
          class="w-2 h-2 rounded-full bg-[#18181B] pointer-events-none"
          title="Pending World Invitations"
        ></span>
      }
    </button>

    <!-- Top Bar Trigger Button (Display Name + Avatar/Icon + Chevron) -->
    <button
      type="button"
      (click)="toggleMenu()"
      [attr.aria-expanded]="isOpen()"
      class="btn-secondary cursor-pointer touch-manipulation"
    >
      @if (auth.avatarUrl(); as avatar) {
        <img
          [src]="avatar"
          alt=""
          class="w-4 h-4 object-cover border border-[#18181B] shrink-0 pointer-events-none"
        />
      } @else {
        <app-icon name="user" [size]="14" />
      }
      <span class="truncate max-w-[110px] sm:max-w-[140px] pointer-events-none">{{ auth.displayName() }}</span>
      <app-icon
        name="chevron-down"
        [size]="13"
        [class]="isOpen() ? 'rotate-180 transition-transform' : 'transition-transform'"
      />
    </button>

    <!-- Dropdown Menu -->
    @if (isOpen()) {
      <div
        class="absolute right-0 top-full mt-2 w-56 z-50 bg-[#FAF8F5] border-2 border-[#18181B] shadow-[4px_4px_0px_#18181B] divide-y divide-[#D6D0C4] text-xs"
      >
        <!-- Signed-in User Identity Header -->
        <div class="p-3 bg-[#EAE4DC]/60 flex items-center gap-2.5">
          <div
            class="w-8 h-8 border border-[#18181B] bg-[#F59E0B] text-[#18181B] font-display text-xs flex items-center justify-center shrink-0 overflow-hidden"
          >
            @if (auth.avatarUrl(); as avatar) {
              <img [src]="avatar" alt="" class="w-full h-full object-cover" />
            } @else {
              {{ auth.displayName().slice(0, 1).toUpperCase() }}
            }
          </div>
          <div class="min-w-0 flex-1">
            <div class="font-bold text-[#18181B] truncate">
              {{ auth.displayName() }}
            </div>
            @if (auth.username()) {
              <div class="font-mono font-bold text-[#1E40AF] text-[11px] truncate">
                &#64;{{ auth.username() }}
              </div>
            }
          </div>
        </div>

        <!-- Navigation Links -->
        <div class="py-1">
          <button
            type="button"
            (click)="goToNotifications($event)"
            [class]="
              worldStore.unreadNotificationsCount() > 0
                ? 'w-full text-left px-3.5 py-2 font-bold text-[#18181B] bg-[#FEF3C7]/60 hover:bg-[#F59E0B]/30 flex items-center justify-between gap-2 transition cursor-pointer'
                : 'w-full text-left px-3.5 py-2 font-bold text-[#18181B] hover:bg-[#EAE4DC] flex items-center justify-between gap-2 transition cursor-pointer'
            "
          >
            <span class="flex items-center gap-2.5 pointer-events-none">
              <app-icon name="bell" [size]="14" />
              <span>Notifications</span>
            </span>
            @if (worldStore.unreadNotificationsCount() > 0) {
              <span class="px-1.5 py-0.2 bg-[#F59E0B] border border-[#18181B] text-[#18181B] font-mono text-[10px] font-bold pointer-events-none">
                {{ worldStore.unreadNotificationsCount() }}
              </span>
            } @else if (worldStore.totalPendingInvitesCount() > 0) {
              <span class="px-1.5 py-0.2 bg-[#EAE4DC] border border-[#18181B] text-[#18181B] font-mono text-[10px] font-bold pointer-events-none">
                {{ worldStore.totalPendingInvitesCount() }}
              </span>
            }
          </button>
          @if (auth.username()) {
            <button
              type="button"
              (click)="goToUserProfile($event)"
              class="w-full text-left px-3.5 py-2 font-bold text-[#18181B] hover:bg-[#EAE4DC] flex items-center gap-2.5 transition cursor-pointer"
            >
              <app-icon name="user" [size]="14" />
              <span>Profile</span>
            </button>
          }
          <button
            type="button"
            (click)="goToProfileSettings($event)"
            class="w-full text-left px-3.5 py-2 font-bold text-[#18181B] hover:bg-[#EAE4DC] flex items-center gap-2.5 transition cursor-pointer"
          >
            <app-icon name="settings" [size]="14" />
            <span>Settings</span>
          </button>
        </div>

        <!-- Logout Action -->
        <div class="py-1">
          <button
            type="button"
            (click)="onSignOut()"
            class="w-full text-left px-3.5 py-2 font-bold text-[#DC2626] hover:bg-[#DC2626] hover:text-white flex items-center gap-2.5 transition cursor-pointer"
          >
            <app-icon name="log-out" [size]="14" />
            <span>Log out</span>
          </button>
        </div>
      </div>
    }
  `,
})
export class UserMenuComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);
  private readonly router = inject(Router);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly isOpen = signal(false);

  ngOnInit(): void {
    void this.worldStore.ensureNotificationsLoaded();
  }

  isOnNotificationsPage(): boolean {
    return this.router.url.startsWith('/notifications');
  }

  async goToNotifications(event?: Event): Promise<void> {
    event?.stopPropagation();
    this.closeMenu();
    await this.router.navigateByUrl('/notifications');
  }

  async goToUserProfile(event?: Event): Promise<void> {
    event?.stopPropagation();
    this.closeMenu();
    const username = this.auth.username();
    if (username) {
      await this.router.navigate(['/users', username]);
    }
  }

  async goToProfileSettings(event?: Event): Promise<void> {
    event?.stopPropagation();
    this.closeMenu();
    await this.router.navigateByUrl('/profile');
  }

  toggleMenu(): void {
    this.isOpen.update((v) => !v);
  }

  closeMenu(): void {
    this.isOpen.set(false);
  }

  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.closeMenu();
    }
  }

  async onSignOut(): Promise<void> {
    this.closeMenu();
    await this.auth.signOut();
  }
}
