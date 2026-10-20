import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent, IconName } from '../../shared/ui/icon';
import { UserMenuComponent } from '../../shared/ui/user-menu';
import {
  DirectWorldInvite,
  FollowingActivityItem,
  slugify,
  WorldRecord,
  WorldStore,
} from '../worlds/world.store';

@Component({
  selector: 'app-dashboard',
  imports: [FormsModule, RouterLink, DatePipe, AlertComponent, IconComponent, UserMenuComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);
  private readonly router = inject(Router);

  readonly showCreateWorldForm = signal(false);
  readonly showAllActivity = signal(false);
  readonly initialActivityLimit = 6;

  readonly worldName = signal('');
  readonly worldTagline = signal('');
  readonly worldSystem = signal('D&D 5e');
  readonly worldOverview = signal('');
  readonly worldIsPublic = signal(true);

  ngOnInit(): void {
    this.worldStore.loadDashboardWorlds();
  }

  openCreateWorld(): void {
    this.worldName.set('');
    this.worldTagline.set('');
    this.worldSystem.set('D&D 5e');
    this.worldOverview.set('');
    this.worldIsPublic.set(true);
    this.showCreateWorldForm.set(true);
  }

  async onCreateWorldSubmit(): Promise<void> {
    const created = await this.worldStore.createWorld({
      name: this.worldName(),
      tagline: this.worldTagline(),
      system: this.worldSystem(),
      overview: this.worldOverview(),
      is_public: this.worldIsPublic(),
    });

    if (created) {
      this.showCreateWorldForm.set(false);
      await this.router.navigate(this.worldStore.worldRouteCommands(created));
    }
  }

  visibleActivityFeed(): FollowingActivityItem[] {
    const all = this.worldStore.followingActivityFeed();
    if (this.showAllActivity()) return all;
    return all.slice(0, this.initialActivityLimit);
  }

  activityLinkCommands(item: FollowingActivityItem): string[] {
    if (item.kind === 'page' && item.page) {
      return [
        '/worlds',
        item.actorUsername,
        this.worldStore.worldSlug(item.world),
        'pages',
        item.page.slug || slugify(item.page.title),
      ];
    }
    return this.worldStore.worldRouteCommands(item.world);
  }

  isMemberOfWorld(world: WorldRecord): boolean {
    const uid = this.auth.user()?.id;
    return Boolean(uid && (world.member_ids ?? []).includes(uid));
  }

  async onAcceptPendingInvite(): Promise<void> {
    const pending = this.worldStore.pendingInvitePreview();
    if (!pending) return;

    const result = await this.worldStore.acceptWorldInvite(pending.token);
    if (result) {
      await this.router.navigate(['/worlds', result.ownerUsername, result.worldSlug]);
    }
  }

  onDeclinePendingInvite(): void {
    this.worldStore.declinePendingInvite();
  }

  async onAcceptDirectInvite(invite: DirectWorldInvite): Promise<void> {
    const result = await this.worldStore.respondToDirectWorldInvite(invite.invite_id, true);
    if (result) {
      await this.router.navigate(['/worlds', result.ownerUsername, result.worldSlug]);
    }
  }

  async onDeclineDirectInvite(invite: DirectWorldInvite): Promise<void> {
    await this.worldStore.respondToDirectWorldInvite(invite.invite_id, false);
  }

  categoryIcon(category: string): IconName {
    const norm = (category ?? '').trim().toLowerCase();
    if (norm.includes('campaign') || norm.includes('adventure')) return 'swords';
    if (norm.includes('character') || norm.includes('npc')) return 'user';
    if (norm.includes('organization') || norm.includes('faction')) return 'users';
    if (norm.includes('location') || norm.includes('city')) return 'map-pin';
    if (norm.includes('item') || norm.includes('relic')) return 'gem';
    if (norm.includes('event') || norm.includes('history')) return 'flame';
    return 'file-text';
  }
}
