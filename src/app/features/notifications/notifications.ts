import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent, IconName } from '../../shared/ui/icon';
import { UserMenuComponent } from '../../shared/ui/user-menu';
import {
  AppNotification,
  DirectWorldInvite,
  WorldInvitePreview,
  WorldStore,
} from '../worlds/world.store';

export type NotificationFilterTab = 'all' | 'unread' | 'invites' | 'updates';

@Component({
  selector: 'app-notifications',
  imports: [RouterLink, DatePipe, AlertComponent, IconComponent, UserMenuComponent],
  templateUrl: './notifications.html',
})
export class NotificationsComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);
  private readonly router = inject(Router);

  readonly activeTab = signal<NotificationFilterTab>('all');

  readonly filteredInvites = computed<AppNotification[]>(() => {
    const tab = this.activeTab();
    if (tab === 'updates') return [];
    const invites = this.worldStore.pendingInviteNotifications();
    if (tab === 'unread') {
      return invites.filter((n) => n.isUnseen);
    }
    return invites;
  });

  readonly filteredActivity = computed<AppNotification[]>(() => {
    const tab = this.activeTab();
    if (tab === 'invites') return [];
    const list = this.worldStore.recentActivityNotifications();
    if (tab === 'unread') {
      return list.filter((n) => n.isUnseen);
    }
    return list;
  });

  ngOnInit(): void {
    void this.worldStore.loadNotifications();
  }

  async onRefresh(): Promise<void> {
    await this.worldStore.loadDashboardWorlds();
  }

  async onAcceptDirectInvite(notif: AppNotification, invite: DirectWorldInvite): Promise<void> {
    this.worldStore.markNotificationSeen(notif.id);
    const result = await this.worldStore.respondToDirectWorldInvite(invite.invite_id, true);
    if (result) {
      await this.router.navigate(['/worlds', result.ownerUsername, result.worldSlug]);
    }
  }

  async onDeclineDirectInvite(notif: AppNotification, invite: DirectWorldInvite): Promise<void> {
    this.worldStore.markNotificationSeen(notif.id);
    await this.worldStore.respondToDirectWorldInvite(invite.invite_id, false);
  }

  async onAcceptLinkInvite(notif: AppNotification, invite: WorldInvitePreview): Promise<void> {
    this.worldStore.markNotificationSeen(notif.id);
    const result = await this.worldStore.acceptWorldInvite(invite.token);
    if (result) {
      await this.router.navigate(['/worlds', result.ownerUsername, result.worldSlug]);
    }
  }

  onDeclineLinkInvite(notif: AppNotification): void {
    this.worldStore.markNotificationSeen(notif.id);
    this.worldStore.declinePendingInvite();
  }

  async onOpenNotification(notif: AppNotification): Promise<void> {
    this.worldStore.markNotificationSeen(notif.id);
    if (notif.routeCommands && notif.routeCommands.length > 0) {
      await this.router.navigate(notif.routeCommands);
    }
  }

  async onToggleFollowBack(notif: AppNotification, profile: UserProfile): Promise<void> {
    this.worldStore.markNotificationSeen(notif.id);
    await this.worldStore.toggleFollowUser(profile);
  }

  notificationIcon(notif: AppNotification): IconName {
    switch (notif.kind) {
      case 'world_invite_direct':
      case 'world_invite_link':
        return 'mail';
      case 'page_editor_grant':
        return 'feather';
      case 'new_follower':
        return 'users';
      case 'world_activity':
        return notif.page ? 'file-text' : 'globe';
    }
  }

  badgeClasses(tone: AppNotification['badgeTone']): string {
    switch (tone) {
      case 'amber':
        return 'px-1.5 py-0.5 bg-[#F59E0B] border border-[#18181B] text-[#18181B] text-[10px] font-mono font-bold uppercase';
      case 'crimson':
        return 'px-1.5 py-0.5 bg-[#DC2626] border border-[#18181B] text-white text-[10px] font-mono font-bold uppercase';
      case 'cobalt':
        return 'px-1.5 py-0.5 bg-[#1E40AF] border border-[#18181B] text-white text-[10px] font-mono font-bold uppercase';
      case 'teal':
        return 'px-1.5 py-0.5 bg-[#0D9488] border border-[#18181B] text-white text-[10px] font-mono font-bold uppercase';
      case 'ink':
        return 'px-1.5 py-0.5 bg-[#18181B] border border-[#18181B] text-[#FAF8F5] text-[10px] font-mono font-bold uppercase';
      default:
        return 'px-1.5 py-0.5 bg-[#EAE4DC] border border-[#18181B] text-[#18181B] text-[10px] font-mono font-bold uppercase';
    }
  }
}
