import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent, IconName } from '../../shared/ui/icon';
import { UserMenuComponent } from '../../shared/ui/user-menu';
import { slugify, WorldPageRecord, WorldRecord, WorldStore } from '../worlds/world.store';

@Component({
  selector: 'app-user-profile',
  imports: [FormsModule, RouterLink, DatePipe, AlertComponent, IconComponent, UserMenuComponent],
  templateUrl: './user-profile.html',
})
export class UserProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);

  readonly isLoading = signal(true);
  readonly profile = signal<UserProfile | null>(null);
  readonly worlds = signal<WorldRecord[]>([]);
  readonly allPages = signal<{ page: WorldPageRecord; world: WorldRecord }[]>([]);
  readonly followers = signal<UserProfile[]>([]);
  readonly following = signal<UserProfile[]>([]);
  readonly activeFollowDrawer = signal<'followers' | 'following' | null>(null);
  readonly error = signal<string | null>(null);

  readonly showAllWorlds = signal(false);
  readonly showAllPages = signal(false);
  readonly pageSearchQuery = signal('');

  readonly initialWorldsLimit = 6;
  readonly initialPagesLimit = 6;

  readonly isOwnProfile = computed(() => {
    const currentId = this.auth.user()?.id;
    const viewedId = this.profile()?.id;
    return Boolean(currentId && viewedId && currentId === viewedId);
  });

  readonly isFollowingProfile = computed(() => {
    const p = this.profile();
    if (!p) return false;
    return this.worldStore.isFollowingUser(p.id);
  });

  readonly isRestrictedPrivateProfile = computed(() => {
    const p = this.profile();
    return Boolean(p?.is_private && !this.isOwnProfile());
  });

  readonly visibleWorlds = computed<WorldRecord[]>(() => {
    const list = this.worlds();
    if (this.showAllWorlds()) return list;
    return list.slice(0, this.initialWorldsLimit);
  });

  readonly filteredPages = computed<{ page: WorldPageRecord; world: WorldRecord }[]>(() => {
    const q = this.pageSearchQuery().trim().toLowerCase();
    const list = this.allPages();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.page.title.toLowerCase().includes(q) ||
        item.page.category.toLowerCase().includes(q) ||
        item.world.name.toLowerCase().includes(q) ||
        (item.page.subtitle ?? '').toLowerCase().includes(q)
    );
  });

  readonly visiblePages = computed<{ page: WorldPageRecord; world: WorldRecord }[]>(() => {
    const list = this.filteredPages();
    if (this.showAllPages() || this.pageSearchQuery().trim()) {
      return list;
    }
    return list.slice(0, this.initialPagesLimit);
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe(async (params) => {
      const usernameParam = (params.get('username') ?? '').trim().replace(/^@/, '');
      if (!usernameParam) return;

      this.isLoading.set(true);
      this.error.set(null);
      this.profile.set(null);
      this.worlds.set([]);
      this.allPages.set([]);
      this.followers.set([]);
      this.following.set([]);
      this.activeFollowDrawer.set(null);
      this.showAllWorlds.set(false);
      this.showAllPages.set(false);
      this.pageSearchQuery.set('');

      const resolvedProfile = await this.auth.fetchProfileByUsername(usernameParam);
      if (!resolvedProfile) {
        this.error.set(`User "@${usernameParam}" was not found.`);
        this.isLoading.set(false);
        return;
      }

      this.profile.set(resolvedProfile);

      // Canonicalize URL if the user changed their handle or used different casing
      if (resolvedProfile.username.toLowerCase() !== usernameParam.toLowerCase()) {
        this.router.navigate(['/users', resolvedProfile.username], { replaceUrl: true });
      }

      const isOwner = this.auth.user()?.id === resolvedProfile.id;

      // Always load follower & following counts
      const followListsPromise = this.worldStore.fetchProfileFollowLists(resolvedProfile.id);

      if (resolvedProfile.is_private && !isOwner) {
        const followLists = await followListsPromise;
        this.followers.set(followLists.followers);
        this.following.set(followLists.following);
        this.isLoading.set(false);
        return;
      }

      const [{ worlds, pages }, followLists] = await Promise.all([
        this.worldStore.fetchProfileWorldsAndRecentPages(resolvedProfile.id),
        followListsPromise,
      ]);

      this.worlds.set(worlds);
      this.allPages.set(pages);
      this.followers.set(followLists.followers);
      this.following.set(followLists.following);
      this.isLoading.set(false);
    });
  }

  async onToggleFollow(): Promise<void> {
    const p = this.profile();
    const currentProfile = this.auth.profile();
    if (!p || this.isOwnProfile()) return;

    const nowFollowing = await this.worldStore.toggleFollowUser(p);
    if (currentProfile) {
      if (nowFollowing) {
        this.followers.update((list) =>
          list.some((u) => u.id === currentProfile.id) ? list : [currentProfile, ...list]
        );
      } else {
        this.followers.update((list) => list.filter((u) => u.id !== currentProfile.id));
      }
    }
  }

  toggleFollowDrawer(tab: 'followers' | 'following'): void {
    this.activeFollowDrawer.update((curr) => (curr === tab ? null : tab));
  }

  /**
   * Computes the clean (or disambiguated) slug for a World on this user's profile.
   */
  profileWorldSlug(world: WorldRecord): string {
    const base = slugify(world.name);
    const sameName = this.worlds()
      .filter((w) => slugify(w.name) === base)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (sameName.length <= 1 || sameName[0]?.id === world.id) {
      return base;
    }
    return `${base}-${world.id.slice(0, 6).toLowerCase()}`;
  }

  worldLinkCommands(world: WorldRecord): string[] {
    return [
      '/worlds',
      this.worldStore.worldOwnerUsername(world),
      this.profileWorldSlug(world),
    ];
  }

  /**
   * Computes the clean (or disambiguated) slug for a Page inside its World.
   */
  profilePageSlug(page: WorldPageRecord): string {
    const base = slugify(page.title);
    const sameWorldSameTitle = this.allPages()
      .map((item) => item.page)
      .filter((p) => p.world_id === page.world_id && slugify(p.title) === base)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (sameWorldSameTitle.length <= 1 || sameWorldSameTitle[0]?.id === page.id) {
      return base;
    }
    return `${base}-${page.id.slice(0, 6).toLowerCase()}`;
  }

  pageLinkCommands(item: { page: WorldPageRecord; world: WorldRecord }): string[] {
    return [
      '/worlds',
      this.worldStore.worldOwnerUsername(item.world),
      this.profileWorldSlug(item.world),
      'pages',
      this.profilePageSlug(item.page),
    ];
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
