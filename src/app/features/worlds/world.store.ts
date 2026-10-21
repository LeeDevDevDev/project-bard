import { computed, inject, Injectable } from '@angular/core';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { SignalStore } from '../../core/state/signal-store';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { ToastStore } from '../../core/ui/toast.store';

export interface WorldRecord {
  id: string;
  owner_id: string;
  name: string;
  slug?: string;
  tagline: string;
  system: string;
  overview: string;
  is_public: boolean;
  allow_member_page_creation?: boolean;
  member_ids?: string[];
  trusted_member_ids?: string[];
  invite_token?: string;
  created_at: string;
  updated_at: string;
  owner?: Pick<UserProfile, 'username' | 'display_name' | 'avatar_url'>;
}

export interface WorldInvitePreview {
  token: string;
  world_id: string;
  world_name: string;
  world_slug: string;
  tagline: string;
  system: string;
  is_public: boolean;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  owner_avatar_url: string | null;
  member_count: number;
  is_already_member: boolean;
}

export interface DirectWorldInvite {
  invite_id: string;
  world_id: string;
  world_name: string;
  world_slug: string;
  tagline: string;
  system: string;
  is_public: boolean;
  role: 'member' | 'trusted';
  created_at: string;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  owner_avatar_url: string | null;
}

export interface OutgoingWorldInvite {
  id: string;
  world_id: string;
  invited_user_id: string;
  role: 'member' | 'trusted';
  created_at: string;
  invited_user?: UserProfile;
}

export interface InfoboxField {
  label: string;
  value: string;
}

export interface InfoboxSection {
  title: string;
  imageUrl?: string;
  imageCaption?: string;
  fields: InfoboxField[];
}

export interface WorldPageRecord {
  id: string;
  world_id: string;
  creator_id: string;
  title: string;
  slug?: string;
  subtitle: string;
  category: string;
  tags: string[];
  content: string;
  infobox?: InfoboxSection[];
  is_private: boolean;
  is_draft?: boolean;
  trusted_user_ids: string[];
  editor_user_ids: string[];
  allow_all_members_edit: boolean;
  created_at: string;
  updated_at: string;
  hasLoadedBody?: boolean;
}

export interface PageSecretBlock {
  id: string;
  page_id: string;
  world_id: string;
  creator_id: string;
  heading: string;
  content: string;
  trusted_user_ids: string[];
  created_at: string;
}

export interface CategorySummary {
  category: string;
  count: number;
}

export interface CategoryPagesSlice {
  pages: WorldPageRecord[];
  isLoading: boolean;
  hasLoaded: boolean;
  hasMore: boolean;
}

export interface CategoryGroup {
  category: string;
  totalCount: number;
  pages: WorldPageRecord[];
  isLoading: boolean;
  hasLoaded: boolean;
  hasMore: boolean;
}

export interface FollowingActivityItem {
  id: string;
  kind: 'page' | 'world';
  updated_at: string;
  created_at: string;
  isNew: boolean;
  actorUsername: string;
  actorDisplayName: string;
  actorAvatarUrl?: string | null;
  world: WorldRecord;
  page?: WorldPageRecord;
}

export interface RecentFollowerEvent {
  follower: UserProfile;
  created_at: string;
}

export interface AssignedEditorPageItem {
  page: WorldPageRecord;
  world: WorldRecord;
}

export type NotificationKind =
  | 'world_invite_direct'
  | 'world_invite_link'
  | 'page_editor_grant'
  | 'new_follower'
  | 'world_activity';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  created_at: string;
  isUnseen: boolean;
  isActionableInvite: boolean;
  actorId?: string;
  actorUsername: string;
  actorDisplayName: string;
  actorAvatarUrl?: string | null;
  actorProfile?: UserProfile;
  title: string;
  subtitle?: string;
  badgeLabel: string;
  badgeTone: 'amber' | 'crimson' | 'cobalt' | 'teal' | 'ink' | 'muted';
  routeCommands?: string[];
  directInvite?: DirectWorldInvite;
  linkInvite?: WorldInvitePreview;
  world?: WorldRecord;
  page?: WorldPageRecord;
}

export interface WorldState {
  myWorlds: WorldRecord[];
  followedWorlds: WorldRecord[];
  communityWorlds: WorldRecord[];
  followingUserIds: string[];
  followingActivityFeed: FollowingActivityItem[];
  recentFollowerEvents: RecentFollowerEvent[];
  assignedEditorPages: AssignedEditorPageItem[];
  seenNotificationIds: string[];
  hasLoadedNotifications: boolean;
  isLoadingNotifications: boolean;
  isTogglingFollow: boolean;
  pendingInvitePreview: WorldInvitePreview | null;
  incomingWorldInvites: DirectWorldInvite[];
  isProcessingInvite: boolean;
  activeWorld: WorldRecord | null;
  activeWorldPages: WorldPageRecord[];
  categorySummaries: CategorySummary[];
  categoryPagesState: Record<string, CategoryPagesSlice>;
  sidebarSearchResults: WorldPageRecord[] | null;
  isSearchingSidebar: boolean;
  activeWorldMembers: UserProfile[];
  activeWorldPendingInvites: OutgoingWorldInvite[];
  activePageId: string | null;
  activePageSecrets: PageSecretBlock[];
  hasLoadedDashboard: boolean;
  isLoading: boolean;
  isLoadingSidebar: boolean;
  isLoadingPage: boolean;
  error: string | null;
}

const INITIAL_WORLD_STATE: WorldState = {
  myWorlds: [],
  followedWorlds: [],
  communityWorlds: [],
  followingUserIds: [],
  followingActivityFeed: [],
  recentFollowerEvents: [],
  assignedEditorPages: [],
  seenNotificationIds: [],
  hasLoadedNotifications: false,
  isLoadingNotifications: false,
  isTogglingFollow: false,
  pendingInvitePreview: null,
  incomingWorldInvites: [],
  isProcessingInvite: false,
  activeWorld: null,
  activeWorldPages: [],
  categorySummaries: [],
  categoryPagesState: {},
  sidebarSearchResults: null,
  isSearchingSidebar: false,
  activeWorldMembers: [],
  activeWorldPendingInvites: [],
  activePageId: null,
  activePageSecrets: [],
  hasLoadedDashboard: false,
  isLoading: false,
  isLoadingSidebar: false,
  isLoadingPage: false,
  error: null,
};

export const DEFAULT_CATEGORY_SUGGESTIONS = [
  'Campaign',
  'Character',
  'Organization',
  'Location',
  'Item',
  'Event',
];

export const CATEGORY_PAGE_BATCH_SIZE = 20;

export function slugify(text: string): string {
  return (
    (text ?? '')
      .toLowerCase()
      .trim()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled'
  );
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    (value ?? '').trim()
  );
}

const LIGHTWEIGHT_PAGE_COLUMNS =
  'id, world_id, creator_id, title, subtitle, category, tags, is_private, trusted_user_ids, editor_user_ids, allow_all_members_edit, created_at, updated_at';

export const DRAFT_TAG_MARKER = '__draft__';

@Injectable({
  providedIn: 'root',
})
export class WorldStore extends SignalStore<WorldState> {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastStore);

  readonly myWorlds = this.select((s) => s.myWorlds);
  readonly followedWorlds = this.select((s) => s.followedWorlds);
  readonly communityWorlds = this.select((s) => s.communityWorlds);
  readonly followingUserIds = this.select((s) => s.followingUserIds);
  readonly followingActivityFeed = this.select((s) => s.followingActivityFeed);
  readonly recentFollowerEvents = this.select((s) => s.recentFollowerEvents);
  readonly assignedEditorPages = this.select((s) => s.assignedEditorPages);
  readonly seenNotificationIds = this.select((s) => s.seenNotificationIds);
  readonly hasLoadedNotifications = this.select((s) => s.hasLoadedNotifications);
  readonly isLoadingNotifications = this.select((s) => s.isLoadingNotifications);
  readonly isTogglingFollow = this.select((s) => s.isTogglingFollow);
  readonly pendingInvitePreview = this.select((s) => s.pendingInvitePreview);
  readonly incomingWorldInvites = this.select((s) => s.incomingWorldInvites);
  readonly isProcessingInvite = this.select((s) => s.isProcessingInvite);
  readonly activeWorld = this.select((s) => s.activeWorld);
  readonly activeWorldPages = this.select((s) => s.activeWorldPages);
  readonly categorySummaries = this.select((s) => s.categorySummaries);
  readonly categoryPagesState = this.select((s) => s.categoryPagesState);
  readonly sidebarSearchResults = this.select((s) => s.sidebarSearchResults);
  readonly isSearchingSidebar = this.select((s) => s.isSearchingSidebar);
  readonly activeWorldMembers = this.select((s) => s.activeWorldMembers);
  readonly activeWorldPendingInvites = this.select((s) => s.activeWorldPendingInvites);
  readonly activePageId = this.select((s) => s.activePageId);
  readonly activePageSecrets = this.select((s) => s.activePageSecrets);
  readonly hasLoadedDashboard = this.select((s) => s.hasLoadedDashboard);
  readonly isLoading = this.select((s) => s.isLoading);
  readonly isLoadingSidebar = this.select((s) => s.isLoadingSidebar);
  readonly isLoadingPage = this.select((s) => s.isLoadingPage);
  readonly error = this.select((s) => s.error);

  readonly totalPendingInvitesCount = computed<number>(() => {
    const linkInvite = this.pendingInvitePreview();
    const directInvites = this.incomingWorldInvites();
    const linkCount =
      linkInvite && !directInvites.some((d) => d.world_id === linkInvite.world_id) ? 1 : 0;
    return directInvites.length + linkCount;
  });

  /**
   * Unified Notifications Feed combining:
   * 1. Direct `@username` World Invitations
   * 2. Pending World Invite Link tokens
   * 3. Per-Page Edit Permission grants
   * 4. New Followers
   * 5. Recent World & Page Updates from followed creators & member worlds
   */
  readonly notifications = computed<AppNotification[]>(() => {
    const seenSet = new Set<string>(this.seenNotificationIds());
    const directInvites = this.incomingWorldInvites();
    const linkInvite = this.pendingInvitePreview();
    const editorGrants = this.assignedEditorPages();
    const followers = this.recentFollowerEvents();
    const activity = this.followingActivityFeed();

    const items: AppNotification[] = [];

    // 1. Direct @username World Invitations
    for (const inv of directInvites) {
      const id = `invite-direct-${inv.invite_id}`;
      items.push({
        id,
        kind: 'world_invite_direct',
        created_at: inv.created_at || new Date().toISOString(),
        isUnseen: !seenSet.has(id),
        isActionableInvite: true,
        actorId: inv.owner_id,
        actorUsername: inv.owner_username,
        actorDisplayName: inv.owner_display_name,
        actorAvatarUrl: inv.owner_avatar_url,
        title: `invited you to join "${inv.world_name}" as a ${
          inv.role === 'trusted' ? 'Trusted Player' : 'Member'
        }`,
        subtitle: inv.tagline || `${inv.system} • ${inv.is_public ? 'Public Wiki' : 'Private World'}`,
        badgeLabel: inv.role === 'trusted' ? 'TRUSTED INVITE' : 'WORLD INVITE',
        badgeTone: inv.role === 'trusted' ? 'crimson' : 'amber',
        directInvite: inv,
      });
    }

    // 2. Pending Link Invitation (if not already covered by a direct invite for the same world)
    if (linkInvite && !directInvites.some((d) => d.world_id === linkInvite.world_id)) {
      const id = `invite-link-${linkInvite.world_id}`;
      items.push({
        id,
        kind: 'world_invite_link',
        created_at: new Date().toISOString(),
        isUnseen: !seenSet.has(id),
        isActionableInvite: true,
        actorId: linkInvite.owner_id,
        actorUsername: linkInvite.owner_username,
        actorDisplayName: linkInvite.owner_display_name,
        actorAvatarUrl: linkInvite.owner_avatar_url,
        title: `invited you via invite link to join "${linkInvite.world_name}"`,
        subtitle:
          linkInvite.tagline ||
          `${linkInvite.system} • ${linkInvite.is_public ? 'Public Wiki' : 'Private World'}`,
        badgeLabel: 'INVITE LINK',
        badgeTone: 'amber',
        linkInvite,
      });
    }

    // 3. Per-Page Edit Permission Grants
    for (const grant of editorGrants) {
      const id = `editor-grant-${grant.page.id}`;
      const ownerUsername = this.worldOwnerUsername(grant.world);
      const ownerDisplayName = grant.world.owner?.display_name || 'World Master';
      const pageSlugVal = grant.page.slug || slugify(grant.page.title);
      items.push({
        id,
        kind: 'page_editor_grant',
        created_at: grant.page.updated_at || grant.page.created_at,
        isUnseen: !seenSet.has(id),
        isActionableInvite: false,
        actorId: grant.world.owner_id,
        actorUsername: ownerUsername,
        actorDisplayName: ownerDisplayName,
        actorAvatarUrl: grant.world.owner?.avatar_url,
        title: grant.page.allow_all_members_edit
          ? `opened "${grant.page.title}" for all members to edit`
          : `granted you edit access to "${grant.page.title}"`,
        subtitle: `in ${grant.world.name} • ${grant.page.category}`,
        badgeLabel: grant.page.allow_all_members_edit ? 'PARTY EDITABLE' : 'PAGE EDITOR',
        badgeTone: 'cobalt',
        routeCommands: [
          '/worlds',
          ownerUsername,
          this.worldSlug(grant.world),
          'pages',
          pageSlugVal,
        ],
        world: grant.world,
        page: grant.page,
      });
    }

    // 4. New Followers
    for (const f of followers) {
      const id = `follower-${f.follower.id}`;
      items.push({
        id,
        kind: 'new_follower',
        created_at: f.created_at,
        isUnseen: !seenSet.has(id),
        isActionableInvite: false,
        actorId: f.follower.id,
        actorUsername: f.follower.username,
        actorDisplayName: f.follower.display_name,
        actorAvatarUrl: f.follower.avatar_url,
        actorProfile: f.follower,
        title: 'started following your Worlds',
        subtitle: f.follower.bio || `@${f.follower.username}`,
        badgeLabel: 'NEW FOLLOWER',
        badgeTone: 'teal',
        routeCommands: ['/users', f.follower.username],
      });
    }

    // 5. Recent World & Page Updates from Followed Creators / Member Worlds
    const editorGrantPageIds = new Set(editorGrants.map((g) => g.page.id));
    for (const act of activity) {
      if (act.kind === 'page' && act.page && editorGrantPageIds.has(act.page.id)) {
        continue;
      }
      const id = `activity-${act.id}-${act.updated_at}`;
      const routeCommands =
        act.kind === 'page' && act.page
          ? [
              '/worlds',
              act.actorUsername,
              this.worldSlug(act.world),
              'pages',
              act.page.slug || slugify(act.page.title),
            ]
          : this.worldRouteCommands(act.world);

      items.push({
        id,
        kind: 'world_activity',
        created_at: act.updated_at,
        isUnseen: !seenSet.has(id),
        isActionableInvite: false,
        actorId: act.world.owner_id,
        actorUsername: act.actorUsername,
        actorDisplayName: act.actorDisplayName,
        actorAvatarUrl: act.actorAvatarUrl,
        title:
          act.kind === 'page' && act.page
            ? `${act.isNew ? 'published a new page' : 'updated'} "${act.page.title}"`
            : `${act.isNew ? 'created a new World' : 'updated World'} "${act.world.name}"`,
        subtitle:
          act.kind === 'page' && act.page
            ? `in ${act.world.name} • ${act.page.category}`
            : act.world.tagline || act.world.system,
        badgeLabel:
          act.kind === 'page'
            ? act.isNew
              ? 'NEW PAGE'
              : 'PAGE UPDATE'
            : act.isNew
              ? 'NEW WORLD'
              : 'WORLD UPDATE',
        badgeTone: act.isNew ? 'amber' : 'muted',
        routeCommands,
        world: act.world,
        page: act.page,
      });
    }

    return items.sort((a, b) => {
      if (a.isActionableInvite !== b.isActionableInvite) {
        return a.isActionableInvite ? -1 : 1;
      }
      return b.created_at.localeCompare(a.created_at);
    });
  });

  readonly pendingInviteNotifications = computed<AppNotification[]>(() =>
    this.notifications().filter((n) => n.isActionableInvite)
  );

  readonly recentActivityNotifications = computed<AppNotification[]>(() =>
    this.notifications().filter((n) => !n.isActionableInvite)
  );

  readonly unreadNotificationsCount = computed<number>(() =>
    this.notifications().filter((n) => n.isUnseen).length
  );

  readonly showDashboardSkeleton = computed(
    () => !this.hasLoadedDashboard() || (this.isLoading() && this.myWorlds().length === 0)
  );

  readonly isActiveWorldOwner = computed(() => {
    const userId = this.auth.user()?.id;
    const worldOwnerId = this.activeWorld()?.owner_id;
    return Boolean(userId && worldOwnerId && userId === worldOwnerId);
  });

  readonly isActiveWorldMember = computed(() => {
    const userId = this.auth.user()?.id;
    if (!userId || this.isActiveWorldOwner()) return false;
    const worldMemberIds = this.activeWorld()?.member_ids ?? [];
    const trustedIds = this.activeWorld()?.trusted_member_ids ?? [];
    return (
      worldMemberIds.includes(userId) ||
      trustedIds.includes(userId) ||
      this.activeWorldMembers().some((m) => m.id === userId)
    );
  });

  readonly isActiveWorldTrustedMember = computed(() => {
    const userId = this.auth.user()?.id;
    if (!userId || this.isActiveWorldOwner()) return false;
    const trustedIds = this.activeWorld()?.trusted_member_ids ?? [];
    return trustedIds.includes(userId);
  });

  isTrustedMember(memberId: string | undefined | null): boolean {
    if (!memberId) return false;
    const trustedIds = this.activeWorld()?.trusted_member_ids ?? [];
    return trustedIds.includes(memberId);
  }

  /**
   * Whether the currently signed-in user can create new pages in the active World:
   * True for the World Owner, or for World Members when `allow_member_page_creation` is enabled.
   */
  readonly canCreatePagesInActiveWorld = computed<boolean>(() => {
    if (this.isActiveWorldOwner()) return true;
    if (
      this.isActiveWorldMember() &&
      Boolean(this.activeWorld()?.allow_member_page_creation)
    ) {
      return true;
    }
    return false;
  });

  readonly activePage = computed<WorldPageRecord | null>(() => {
    const pageId = this.activePageId();
    if (!pageId) return null;
    return this.activeWorldPages().find((p) => p.id === pageId) ?? null;
  });

  /**
   * Unpublished Draft Pages in the active World (strictly visible only to the World Owner).
   */
  readonly draftPages = computed<WorldPageRecord[]>(() => {
    if (!this.isActiveWorldOwner()) return [];
    return this.activeWorldPages().filter((p) => Boolean(p.is_draft));
  });

  /**
   * Checks whether the current user can edit a given page's Public Wiki & Infobox.
   * - World Owner: can edit all pages (including Secret Notes, Privacy & Permissions).
   * - World Member: can edit if `allow_all_members_edit` is true on the page,
   *   or their UUID is in `page.editor_user_ids`, or they created the page (`page.creator_id`).
   */
  canEditPage(page: WorldPageRecord | null | undefined): boolean {
    if (!page) return false;
    if (this.isActiveWorldOwner()) return true;
    const userId = this.auth.user()?.id;
    if (!userId || !this.isActiveWorldMember()) return false;
    return (
      Boolean(page.allow_all_members_edit) ||
      (page.editor_user_ids ?? []).includes(userId) ||
      page.creator_id === userId
    );
  }

  readonly canEditActivePage = computed<boolean>(() => {
    return this.canEditPage(this.activePage());
  });

  /**
   * Resolves the UserProfiles of World Members explicitly granted edit permission on the active page.
   */
  readonly activePageEditors = computed<UserProfile[]>(() => {
    const page = this.activePage();
    const world = this.activeWorld();
    if (!page || !world) return [];
    const editorIdSet = new Set<string>(page.editor_user_ids ?? []);
    if (page.creator_id && page.creator_id !== world.owner_id) {
      editorIdSet.add(page.creator_id);
    }
    return this.activeWorldMembers().filter((m) => editorIdSet.has(m.id));
  });

  readonly activePageSecretContent = computed<string>(() => {
    const secrets = this.activePageSecrets();
    if (secrets.length === 0) return '';
    return secrets.map((s) => s.content).join('\n');
  });

  readonly hasSecretClearance = computed<boolean>(() => {
    return (
      this.isActiveWorldOwner() ||
      this.isActiveWorldTrustedMember() ||
      this.activePageSecrets().length > 0
    );
  });

  /**
   * Total number of accessible pages in the active World across all categories
   * (accurate even when categories are lazy-loaded on demand).
   */
  readonly totalWorldPageCount = computed<number>(() => {
    const summaries = this.categorySummaries();
    if (summaries.length > 0) {
      return summaries.reduce((acc, item) => acc + item.count, 0);
    }
    return this.activeWorldPages().length;
  });

  /**
   * Dynamically exposes all categories in the active World with their total page count
   * and their lazy-loaded page list.
   */
  readonly pagesByCategory = computed<CategoryGroup[]>(() => {
    const summaries = this.categorySummaries();
    const sliceMap = this.categoryPagesState();

    return [...summaries]
      .sort((a, b) => {
        if (a.category.toLowerCase() === 'campaign') return -1;
        if (b.category.toLowerCase() === 'campaign') return 1;
        return a.category.localeCompare(b.category);
      })
      .map((summary) => {
        const key = summary.category.trim();
        const slice = sliceMap[key];
        const loadedPages = slice?.pages ?? [];
        return {
          category: key,
          totalCount: summary.count,
          pages: loadedPages,
          isLoading: slice?.isLoading ?? false,
          hasLoaded: slice?.hasLoaded ?? false,
          hasMore: slice ? loadedPages.length < summary.count : summary.count > 0,
        };
      });
  });

  /**
   * Combines default suggestions with any custom categories the user has already created in this World.
   */
  readonly availableCategories = computed<string[]>(() => {
    const set = new Set<string>(DEFAULT_CATEGORY_SUGGESTIONS);
    for (const summary of this.categorySummaries()) {
      if (summary.category?.trim()) {
        set.add(summary.category.trim());
      }
    }
    for (const p of this.activeWorldPages()) {
      if (p.category?.trim()) {
        set.add(p.category.trim());
      }
    }
    return Array.from(set);
  });

  constructor() {
    super('WorldStore', INITIAL_WORLD_STATE);
  }

  private mapRawPage(p: Partial<WorldPageRecord>, hasLoadedBody = false): WorldPageRecord {
    const rawTags = Array.isArray(p.tags) ? p.tags : [];
    const isDraft = Boolean(p.is_draft) || rawTags.includes(DRAFT_TAG_MARKER);
    const cleanTags = rawTags.filter((t) => t !== DRAFT_TAG_MARKER);

    return {
      id: p.id!,
      world_id: p.world_id!,
      creator_id: p.creator_id!,
      title: p.title ?? '',
      slug: p.slug ?? slugify(p.title ?? ''),
      subtitle: p.subtitle ?? '',
      category: (p.category || 'Uncategorized').trim(),
      tags: cleanTags,
      content: p.content ?? '',
      infobox: p.infobox ?? [],
      is_private: Boolean(p.is_private),
      is_draft: isDraft,
      trusted_user_ids: p.trusted_user_ids ?? [],
      editor_user_ids: p.editor_user_ids ?? [],
      allow_all_members_edit: Boolean(p.allow_all_members_edit),
      created_at: p.created_at ?? '',
      updated_at: p.updated_at ?? '',
      hasLoadedBody,
    };
  }

  private encodePageTags(tags: string[], isDraft: boolean): string[] {
    const clean = (tags ?? []).filter((t) => t !== DRAFT_TAG_MARKER);
    return isDraft ? [...clean, DRAFT_TAG_MARKER] : clean;
  }

  private mergePagesIntoCache(
    existing: WorldPageRecord[],
    incoming: WorldPageRecord[]
  ): WorldPageRecord[] {
    const map = new Map<string, WorldPageRecord>();
    for (const p of existing) {
      map.set(p.id, p);
    }
    for (const inc of incoming) {
      const prev = map.get(inc.id);
      if (prev && prev.hasLoadedBody && !inc.hasLoadedBody) {
        map.set(inc.id, {
          ...inc,
          content: prev.content,
          infobox: prev.infobox,
          editor_user_ids:
            inc.editor_user_ids && inc.editor_user_ids.length > 0
              ? inc.editor_user_ids
              : prev.editor_user_ids,
          allow_all_members_edit:
            inc.allow_all_members_edit || prev.allow_all_members_edit,
          hasLoadedBody: true,
        });
      } else {
        map.set(inc.id, inc);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async loadDashboardWorlds(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;

    this.patchState({ isLoading: true, error: null }, 'Load Dashboard Worlds');

    const [worldsRes, followsRes] = await Promise.all([
      this.supabase
        .from('worlds')
        .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
        .order('updated_at', { ascending: false }),
      this.supabase
        .from('user_follows')
        .select('following_id')
        .eq('follower_id', userId),
    ]);

    if (worldsRes.error) {
      this.patchState(
        { hasLoadedDashboard: true, isLoading: false, error: worldsRes.error.message },
        'Load Worlds Failed'
      );
      return;
    }

    const followingIds = !followsRes.error
      ? ((followsRes.data ?? []) as { following_id: string }[]).map((r) => r.following_id)
      : this.followingUserIds();
    const followingSet = new Set<string>(followingIds);

    const allWorlds = (worldsRes.data ?? []) as WorldRecord[];
    const myWorlds = allWorlds.filter((w) => w.owner_id === userId);
    const followedWorlds = allWorlds.filter(
      (w) =>
        w.owner_id !== userId &&
        (followingSet.has(w.owner_id) || (w.member_ids ?? []).includes(userId))
    );
    const communityWorlds = allWorlds.filter((w) => w.owner_id !== userId && w.is_public);

    // Build the Following Activity Feed (recent page & world updates from followed users / member worlds)
    let activityFeed: FollowingActivityItem[] = [];
    let assignedEditorPages: AssignedEditorPageItem[] = [];
    if (followedWorlds.length > 0) {
      const worldById = new Map<string, WorldRecord>(followedWorlds.map((w) => [w.id, w]));
      const followedWorldIds = followedWorlds.map((w) => w.id);

      const recentPagesRes = await this.supabase
        .from('world_pages')
        .select(LIGHTWEIGHT_PAGE_COLUMNS)
        .in('world_id', followedWorldIds)
        .order('updated_at', { ascending: false })
        .limit(20);

      const mappedRecentPages = (
        (recentPagesRes.data ?? []) as Partial<WorldPageRecord>[]
      )
        .map((raw) => this.mapRawPage(raw, false))
        .filter((page) => !page.is_draft);

      assignedEditorPages = mappedRecentPages
        .filter((page) => {
          const parentWorld = worldById.get(page.world_id);
          if (!parentWorld || page.creator_id === userId) return false;
          const isMember =
            (parentWorld.member_ids ?? []).includes(userId) ||
            (parentWorld.trusted_member_ids ?? []).includes(userId);
          if (!isMember) return false;
          return (
            Boolean(page.allow_all_members_edit) ||
            (page.editor_user_ids ?? []).includes(userId)
          );
        })
        .map((page) => ({
          page,
          world: worldById.get(page.world_id)!,
        }));

      const pageItems: FollowingActivityItem[] = mappedRecentPages
        .map((page): FollowingActivityItem | null => {
          const parentWorld = worldById.get(page.world_id);
          if (!parentWorld) return null;
          const isNew =
            Math.abs(
              new Date(page.updated_at).getTime() - new Date(page.created_at).getTime()
            ) < 60_000;
          return {
            id: `page-${page.id}`,
            kind: 'page',
            updated_at: page.updated_at,
            created_at: page.created_at,
            isNew,
            actorUsername: this.worldOwnerUsername(parentWorld),
            actorDisplayName: parentWorld.owner?.display_name || 'Chronicler',
            actorAvatarUrl: parentWorld.owner?.avatar_url,
            world: parentWorld,
            page,
          };
        })
        .filter((item): item is FollowingActivityItem => item !== null);

      const worldItems: FollowingActivityItem[] = followedWorlds.map((w) => {
        const isNew =
          Math.abs(new Date(w.updated_at).getTime() - new Date(w.created_at).getTime()) <
          60_000;
        return {
          id: `world-${w.id}`,
          kind: 'world' as const,
          updated_at: w.updated_at,
          created_at: w.created_at,
          isNew,
          actorUsername: this.worldOwnerUsername(w),
          actorDisplayName: w.owner?.display_name || 'Chronicler',
          actorAvatarUrl: w.owner?.avatar_url,
          world: w,
        };
      });

      activityFeed = [...pageItems, ...worldItems]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 12);
    }

    this.patchState(
      {
        myWorlds,
        followedWorlds,
        communityWorlds,
        followingUserIds: followingIds,
        followingActivityFeed: activityFeed,
        assignedEditorPages,
        hasLoadedDashboard: true,
        isLoading: false,
        error: null,
      },
      'Dashboard Worlds & Following Feed Loaded'
    );

    void this.loadNotifications();
  }

  // ============================================================================
  // NOTIFICATIONS CENTER (`/notifications`) & UNSEEN TRACKING
  // ============================================================================
  private seenNotificationsStorageKey(userId: string): string {
    return `bard_seen_notifications_${userId}`;
  }

  private loadSeenNotificationIdsFromStorage(userId: string): {
    initialized: boolean;
    seenIds: string[];
  } {
    if (typeof window === 'undefined' || !userId) {
      return { initialized: false, seenIds: [] };
    }
    try {
      const raw = window.localStorage.getItem(this.seenNotificationsStorageKey(userId));
      if (!raw) return { initialized: false, seenIds: [] };
      const parsed = JSON.parse(raw) as { seenIds?: string[] } | string[];
      if (Array.isArray(parsed)) {
        return { initialized: true, seenIds: parsed };
      }
      if (parsed && Array.isArray(parsed.seenIds)) {
        return { initialized: true, seenIds: parsed.seenIds };
      }
    } catch {
      // Ignore storage errors
    }
    return { initialized: false, seenIds: [] };
  }

  private saveSeenNotificationIdsToStorage(userId: string, seenIds: string[]): void {
    if (typeof window === 'undefined' || !userId) return;
    try {
      window.localStorage.setItem(
        this.seenNotificationsStorageKey(userId),
        JSON.stringify({ seenIds: Array.from(new Set(seenIds)) })
      );
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Ensures notifications and pending invitations are loaded for the top navbar bell and `/notifications`.
   */
  async ensureNotificationsLoaded(): Promise<void> {
    if (this.hasLoadedNotifications() || this.isLoadingNotifications()) return;
    await this.loadNotifications();
  }

  /**
   * Refreshes all notification sources (Direct World Invites, Link Invite, Recent Followers,
   * Page Editor Grants, and Followed World Activity) and syncs unseen state.
   */
  async loadNotifications(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;

    this.patchState({ isLoadingNotifications: true }, 'Load Notifications');

    const stored = this.loadSeenNotificationIdsFromStorage(userId);
    if (stored.initialized) {
      this.patchState({ seenNotificationIds: stored.seenIds }, 'Restore Seen Notifications');
    }

    // If Dashboard hasn't been loaded yet in this session, load worlds & activity feed too
    if (!this.hasLoadedDashboard() && !this.isLoading()) {
      await this.loadDashboardWorlds();
      return;
    }

    const [, , followersRes] = await Promise.all([
      this.checkPendingInviteFromStorage(),
      this.loadIncomingDirectInvites(),
      this.supabase
        .from('user_follows')
        .select('follower_id, created_at')
        .eq('following_id', userId)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    let recentFollowerEvents: RecentFollowerEvent[] = [];
    if (!followersRes.error && Array.isArray(followersRes.data) && followersRes.data.length > 0) {
      const rows = followersRes.data as { follower_id: string; created_at: string }[];
      const followerIds = Array.from(new Set(rows.map((r) => r.follower_id)));
      const profilesRes = await this.supabase
        .from('profiles')
        .select('*')
        .in('id', followerIds);
      const profileMap = new Map<string, UserProfile>(
        ((profilesRes.data ?? []) as UserProfile[]).map((p) => [p.id, p])
      );
      recentFollowerEvents = rows
        .map((r): RecentFollowerEvent | null => {
          const prof = profileMap.get(r.follower_id);
          if (!prof) return null;
          return {
            follower: prof,
            created_at: r.created_at,
          };
        })
        .filter((item): item is RecentFollowerEvent => item !== null);
    }

    this.patchState(
      {
        recentFollowerEvents,
        hasLoadedNotifications: true,
        isLoadingNotifications: false,
      },
      `Notifications Loaded (${recentFollowerEvents.length} followers)`
    );

    // First-time baseline initialization: keep all pending invites + up to 2 newest recent notifications
    // as Unseen so new notifications are highlighted without flooding old history.
    if (!stored.initialized) {
      const nonInvites = this.recentActivityNotifications();
      const autoSeenIds = nonInvites.slice(2).map((n) => n.id);
      this.saveSeenNotificationIdsToStorage(userId, autoSeenIds);
      this.patchState(
        { seenNotificationIds: autoSeenIds },
        'Seed Initial Seen Notifications Baseline'
      );
    }
  }

  markNotificationSeen(notificationId: string): void {
    const userId = this.auth.user()?.id;
    if (!userId || !notificationId) return;
    if (this.seenNotificationIds().includes(notificationId)) return;

    const next = [...this.seenNotificationIds(), notificationId];
    this.saveSeenNotificationIdsToStorage(userId, next);
    this.patchState({ seenNotificationIds: next }, 'Mark Notification Seen');
  }

  toggleNotificationSeen(notificationId: string): void {
    const userId = this.auth.user()?.id;
    if (!userId || !notificationId) return;
    const current = this.seenNotificationIds();
    const isCurrentlySeen = current.includes(notificationId);
    const next = isCurrentlySeen
      ? current.filter((id) => id !== notificationId)
      : [...current, notificationId];

    this.saveSeenNotificationIdsToStorage(userId, next);
    this.patchState(
      { seenNotificationIds: next },
      isCurrentlySeen ? 'Mark Notification Unread' : 'Mark Notification Read'
    );
  }

  markAllNotificationsSeen(): void {
    const userId = this.auth.user()?.id;
    if (!userId) return;
    const allIds = Array.from(
      new Set([...this.seenNotificationIds(), ...this.notifications().map((n) => n.id)])
    );
    this.saveSeenNotificationIdsToStorage(userId, allIds);
    this.patchState({ seenNotificationIds: allIds }, 'Mark All Notifications Read');
    this.toast.info('All notifications marked as read.');
  }

  /**
   * Checks whether the current logged-in user follows `targetUserId`.
   */
  isFollowingUser(targetUserId: string | undefined | null): boolean {
    if (!targetUserId) return false;
    return this.followingUserIds().includes(targetUserId);
  }

  /**
   * Ensures the current user's `followingUserIds` list is loaded from Supabase.
   */
  async ensureFollowingIdsLoaded(): Promise<string[]> {
    const userId = this.auth.user()?.id;
    if (!userId) return [];
    const res = await this.supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', userId);
    if (!res.error && res.data) {
      const ids = (res.data as { following_id: string }[]).map((r) => r.following_id);
      this.patchState({ followingUserIds: ids }, 'Following User IDs Loaded');
      return ids;
    }
    return this.followingUserIds();
  }

  /**
   * Follows or unfollows a user and refreshes the Dashboard's Followed Worlds & Activity Feed.
   */
  async toggleFollowUser(targetProfile: UserProfile): Promise<boolean> {
    const userId = this.auth.user()?.id;
    if (!userId || userId === targetProfile.id) return false;

    const currentlyFollowing = this.isFollowingUser(targetProfile.id);
    const nextIds = currentlyFollowing
      ? this.followingUserIds().filter((id) => id !== targetProfile.id)
      : [...this.followingUserIds(), targetProfile.id];

    this.patchState(
      { followingUserIds: nextIds, isTogglingFollow: true },
      currentlyFollowing
        ? `Unfollow @${targetProfile.username}`
        : `Follow @${targetProfile.username}`
    );

    if (currentlyFollowing) {
      const { error } = await this.supabase
        .from('user_follows')
        .delete()
        .eq('follower_id', userId)
        .eq('following_id', targetProfile.id);

      if (error) {
        this.patchState(
          { followingUserIds: this.followingUserIds(), isTogglingFollow: false },
          'Unfollow Failed'
        );
        this.toast.error(error.message);
        return currentlyFollowing;
      }

      this.patchState({ isTogglingFollow: false }, 'Unfollow Confirmed');
      this.toast.info(`Unfollowed @${targetProfile.username}.`);
      void this.loadDashboardWorlds();
      return false;
    } else {
      const { error } = await this.supabase.from('user_follows').insert({
        follower_id: userId,
        following_id: targetProfile.id,
      });

      if (error) {
        this.patchState(
          {
            followingUserIds: this.followingUserIds().filter((id) => id !== targetProfile.id),
            isTogglingFollow: false,
          },
          'Follow Failed'
        );
        this.toast.error(error.message);
        return false;
      }

      this.patchState({ isTogglingFollow: false }, 'Follow Confirmed');
      this.toast.info(`Now following ${targetProfile.display_name} (@${targetProfile.username})!`);
      void this.loadDashboardWorlds();
      return true;
    }
  }

  /**
   * Fetches the Followers and Following user profiles for a given user profile page (`/users/:username`).
   */
  async fetchProfileFollowLists(profileId: string): Promise<{
    followers: UserProfile[];
    following: UserProfile[];
  }> {
    const [, followersRes, followingRes] = await Promise.all([
      this.ensureFollowingIdsLoaded(),
      this.supabase
        .from('user_follows')
        .select('follower_id')
        .eq('following_id', profileId)
        .order('created_at', { ascending: false }),
      this.supabase
        .from('user_follows')
        .select('following_id')
        .eq('follower_id', profileId)
        .order('created_at', { ascending: false }),
    ]);

    const followerIds = !followersRes.error
      ? ((followersRes.data ?? []) as { follower_id: string }[]).map((r) => r.follower_id)
      : [];
    const followingIds = !followingRes.error
      ? ((followingRes.data ?? []) as { following_id: string }[]).map((r) => r.following_id)
      : [];

    const allProfileIds = Array.from(new Set([...followerIds, ...followingIds]));
    if (allProfileIds.length === 0) {
      return { followers: [], following: [] };
    }

    const profilesRes = await this.supabase
      .from('profiles')
      .select('*')
      .in('id', allProfileIds);

    const profileMap = new Map<string, UserProfile>(
      ((profilesRes.data ?? []) as UserProfile[]).map((p) => [p.id, p])
    );

    const followers = followerIds
      .map((id) => profileMap.get(id))
      .filter((p): p is UserProfile => Boolean(p));
    const following = followingIds
      .map((id) => profileMap.get(id))
      .filter((p): p is UserProfile => Boolean(p));

    return { followers, following };
  }

  // ============================================================================
  // WORLD INVITE LINKS (`/invite/:token`) & PENDING INVITE NOTIFICATIONS
  // ============================================================================
  private readonly PENDING_INVITE_KEY = 'bard_pending_invite_token';

  savePendingInviteToken(token: string): void {
    const clean = (token ?? '').trim();
    if (!clean || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(this.PENDING_INVITE_KEY, clean);
    } catch {
      // Ignore storage quota errors
    }
  }

  getPendingInviteToken(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      const val = window.localStorage.getItem(this.PENDING_INVITE_KEY);
      return val?.trim() || null;
    } catch {
      return null;
    }
  }

  clearPendingInviteToken(): void {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(this.PENDING_INVITE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    this.patchState({ pendingInvitePreview: null }, 'Clear Pending Invite');
  }

  /**
   * Fetches safe preview metadata for an invite token (works for both logged-in and logged-out users,
   * and works even for private worlds via the `get_world_invite_preview` SECURITY DEFINER RPC).
   */
  async fetchInvitePreview(token: string): Promise<WorldInvitePreview | null> {
    const clean = (token ?? '').trim();
    if (!clean) return null;

    const rpcRes = await this.supabase.rpc('get_world_invite_preview', { p_token: clean });
    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const row = rpcRes.data[0] as {
        world_id: string;
        world_name: string;
        world_slug: string;
        tagline: string;
        system: string;
        is_public: boolean;
        owner_id: string;
        owner_username: string;
        owner_display_name: string;
        owner_avatar_url: string | null;
        member_count: number | string;
        is_already_member: boolean;
      };
      return {
        token: clean,
        world_id: row.world_id,
        world_name: row.world_name,
        world_slug: row.world_slug || slugify(row.world_name),
        tagline: row.tagline ?? '',
        system: row.system || 'Custom System',
        is_public: Boolean(row.is_public),
        owner_id: row.owner_id,
        owner_username: row.owner_username || 'chronicler',
        owner_display_name: row.owner_display_name || 'Chronicler',
        owner_avatar_url: row.owner_avatar_url ?? null,
        member_count: Number(row.member_count ?? 1),
        is_already_member: Boolean(row.is_already_member),
      };
    }

    // Fallback query if RPC is not yet installed
    const fallbackRes = await this.supabase
      .from('worlds')
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .eq('invite_token', clean)
      .maybeSingle();

    if (fallbackRes.error || !fallbackRes.data) {
      return null;
    }

    const w = fallbackRes.data as WorldRecord;
    const currentUserId = this.auth.user()?.id;
    const isAlready = Boolean(
      currentUserId &&
        (currentUserId === w.owner_id || (w.member_ids ?? []).includes(currentUserId))
    );

    return {
      token: clean,
      world_id: w.id,
      world_name: w.name,
      world_slug: this.worldSlug(w),
      tagline: w.tagline ?? '',
      system: w.system || 'Custom System',
      is_public: Boolean(w.is_public),
      owner_id: w.owner_id,
      owner_username: this.worldOwnerUsername(w),
      owner_display_name: w.owner?.display_name || 'Chronicler',
      owner_avatar_url: w.owner?.avatar_url ?? null,
      member_count: 1 + (w.member_ids?.length ?? 0),
      is_already_member: isAlready,
    };
  }

  /**
   * Checks `localStorage` for a pending invite token saved before signup/login/onboarding,
   * and populates `pendingInvitePreview` so the user gets an interactive notification banner on the Dashboard.
   */
  async checkPendingInviteFromStorage(): Promise<void> {
    const token = this.getPendingInviteToken();
    if (!token) {
      if (this.pendingInvitePreview()) {
        this.patchState({ pendingInvitePreview: null }, 'No Pending Invite Token');
      }
      return;
    }

    const preview = await this.fetchInvitePreview(token);
    if (!preview || preview.is_already_member) {
      this.clearPendingInviteToken();
      return;
    }

    this.patchState({ pendingInvitePreview: preview }, 'Pending Invite Loaded');
  }

  /**
   * Accepts a World Invite Link (`p_token`), adding the current authenticated user to `member_ids`
   * and granting them access to the world's shared pages.
   */
  async acceptWorldInvite(
    token: string
  ): Promise<{ ownerUsername: string; worldSlug: string; worldName: string } | null> {
    const clean = (token ?? '').trim();
    if (!clean) return null;

    this.patchState({ isProcessingInvite: true }, 'Accept World Invite Requested');

    const rpcRes = await this.supabase.rpc('accept_world_invite', { p_token: clean });
    if (rpcRes.error || !Array.isArray(rpcRes.data) || rpcRes.data.length === 0) {
      const msg = rpcRes.error?.message || 'Invalid or expired invite link.';
      this.patchState({ isProcessingInvite: false }, 'Accept World Invite Failed');
      this.toast.error(msg);
      return null;
    }

    const joined = rpcRes.data[0] as {
      world_id: string;
      world_name: string;
      world_slug: string;
      owner_username: string;
    };

    this.clearPendingInviteToken();
    this.patchState(
      { isProcessingInvite: false, hasLoadedDashboard: false },
      `Joined World (${joined.world_name})`
    );
    this.toast.info(`You are now a member of "${joined.world_name}"!`);

    return {
      ownerUsername: joined.owner_username || 'chronicler',
      worldSlug: joined.world_slug || slugify(joined.world_name),
      worldName: joined.world_name,
    };
  }

  /**
   * Declines/dismisses the pending invite notification stored in `localStorage`.
   */
  declinePendingInvite(): void {
    this.clearPendingInviteToken();
    this.toast.info('Invitation declined.');
  }

  /**
   * Loads any pending direct `@username` world invitations for the signed-in user.
   */
  async loadIncomingDirectInvites(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;

    const rpcRes = await this.supabase.rpc('get_my_world_invites');
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const invites: DirectWorldInvite[] = (
        rpcRes.data as {
          invite_id: string;
          world_id: string;
          world_name: string;
          world_slug: string;
          tagline: string;
          system: string;
          is_public: boolean;
          role: string;
          created_at: string;
          owner_id: string;
          owner_username: string;
          owner_display_name: string;
          owner_avatar_url: string | null;
        }[]
      ).map((row) => ({
        invite_id: row.invite_id,
        world_id: row.world_id,
        world_name: row.world_name,
        world_slug: row.world_slug || slugify(row.world_name),
        tagline: row.tagline ?? '',
        system: row.system || 'Custom System',
        is_public: Boolean(row.is_public),
        role: row.role === 'trusted' ? 'trusted' : 'member',
        created_at: row.created_at,
        owner_id: row.owner_id,
        owner_username: row.owner_username || 'chronicler',
        owner_display_name: row.owner_display_name || 'Chronicler',
        owner_avatar_url: row.owner_avatar_url ?? null,
      }));

      this.patchState(
        { incomingWorldInvites: invites },
        `Incoming Direct World Invites Loaded (${invites.length})`
      );
    }
  }

  /**
   * Accepts or declines a direct `@username` World Invitation.
   */
  async respondToDirectWorldInvite(
    inviteId: string,
    accept: boolean
  ): Promise<{ ownerUsername: string; worldSlug: string; worldName: string } | null> {
    if (!inviteId) return null;

    this.patchState({ isProcessingInvite: true }, 'Respond to Direct World Invite');

    const rpcRes = await this.supabase.rpc('respond_to_world_invite', {
      p_invite_id: inviteId,
      p_accept: accept,
    });

    if (rpcRes.error) {
      this.patchState({ isProcessingInvite: false }, 'Respond to Direct Invite Failed');
      this.toast.error(rpcRes.error.message || 'Could not process invitation.');
      return null;
    }

    this.patchState(
      (s) => ({
        isProcessingInvite: false,
        incomingWorldInvites: s.incomingWorldInvites.filter(
          (inv) => inv.invite_id !== inviteId
        ),
        hasLoadedDashboard: accept ? false : s.hasLoadedDashboard,
      }),
      accept ? 'Direct World Invite Accepted' : 'Direct World Invite Declined'
    );

    if (!accept) {
      this.toast.info('Invitation declined.');
      return null;
    }

    if (Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const joined = rpcRes.data[0] as {
        world_id: string;
        world_name: string;
        world_slug: string;
        owner_username: string;
        role: string;
      };
      const roleLabel = joined.role === 'trusted' ? 'Trusted Player' : 'Member';
      this.toast.info(`You joined "${joined.world_name}" as a ${roleLabel}!`);
      return {
        ownerUsername: joined.owner_username || 'chronicler',
        worldSlug: joined.world_slug || slugify(joined.world_name),
        worldName: joined.world_name,
      };
    }

    await this.loadDashboardWorlds();
    return null;
  }

  /**
   * Ensures the active World has an `invite_token` (generating one if needed) and returns it.
   */
  async ensureActiveWorldInviteToken(): Promise<string | null> {
    const active = this.activeWorld();
    if (!active) return null;
    if (active.invite_token?.trim()) {
      return active.invite_token.trim();
    }
    if (!this.isActiveWorldOwner()) return null;
    return this.resetWorldInviteLink(active.id, true);
  }

  /**
   * Resets/regenerates the reusable invite link token for a World (Owner only),
   * immediately invalidating any previously shared link.
   */
  async resetWorldInviteLink(worldId: string, silent = false): Promise<string | null> {
    if (!this.isActiveWorldOwner()) return null;

    const rpcRes = await this.supabase.rpc('regenerate_world_invite_token', {
      p_world_id: worldId,
    });

    let newToken: string | null = null;
    if (!rpcRes.error && typeof rpcRes.data === 'string' && rpcRes.data.trim()) {
      newToken = rpcRes.data.trim();
    } else {
      const fallbackToken = Array.from({ length: 16 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');
      const updateRes = await this.supabase
        .from('worlds')
        .update({ invite_token: fallbackToken })
        .eq('id', worldId)
        .select('invite_token')
        .maybeSingle();

      if (updateRes.error || !updateRes.data) {
        this.toast.error(
          updateRes.error?.message ||
            'Could not generate invite link. Please re-run the SQL migration in Supabase.'
        );
        return null;
      }
      newToken = (updateRes.data as { invite_token: string }).invite_token;
    }

    if (newToken) {
      this.patchState(
        (s) => ({
          activeWorld:
            s.activeWorld?.id === worldId
              ? { ...s.activeWorld, invite_token: newToken! }
              : s.activeWorld,
          myWorlds: s.myWorlds.map((w) =>
            w.id === worldId ? { ...w, invite_token: newToken! } : w
          ),
        }),
        'World Invite Link Regenerated'
      );
      if (!silent) {
        this.toast.info('Invite link reset. Any previous invite link is now invalid.');
      }
    }

    return newToken;
  }

  async createWorld(input: {
    name: string;
    tagline: string;
    system: string;
    overview: string;
    is_public: boolean;
  }): Promise<WorldRecord | null> {
    const userId = this.auth.user()?.id;
    if (!userId) return null;

    const cleanName = input.name.trim();
    if (cleanName.length < 2) {
      this.toast.error('World name must be at least 2 characters.');
      return null;
    }

    this.patchState({ isLoading: true, error: null }, 'Create World Requested');

    const { data, error } = await this.supabase
      .from('worlds')
      .insert({
        owner_id: userId,
        name: cleanName,
        tagline: input.tagline.trim(),
        system: input.system.trim() || 'D&D 5e',
        overview: input.overview.trim(),
        is_public: input.is_public,
      })
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .single();

    if (error || !data) {
      const msg = error?.message ?? 'Failed to create world.';
      this.patchState({ isLoading: false, error: msg }, 'Create World Failed');
      this.toast.error(msg);
      return null;
    }

    const created = data as WorldRecord;
    this.patchState(
      (s) => ({
        myWorlds: [created, ...s.myWorlds],
        activeWorld: created,
        activeWorldPages: [],
        categorySummaries: [],
        categoryPagesState: {},
        sidebarSearchResults: null,
        activePageId: null,
        activePageSecrets: [],
        isLoading: false,
        error: null,
      }),
      'World Created'
    );
    this.toast.info(`World "${created.name}" forged!`);
    return created;
  }

  /**
   * Returns the owner's `@username` handle for a World (used in `/worlds/:username/:worldSlug`).
   */
  worldOwnerUsername(world: WorldRecord): string {
    const fromOwner = world.owner?.username?.trim().toLowerCase();
    if (fromOwner) return fromOwner;
    if (world.owner_id === this.auth.user()?.id && this.auth.username()) {
      return this.auth.username().trim().toLowerCase();
    }
    return 'chronicler';
  }

  /**
   * Returns a clean URL slug for a World (e.g. "forgotten-realms").
   */
  worldSlug(world: WorldRecord): string {
    const base = slugify(world.name);
    const knownMap = new Map<string, WorldRecord>();
    for (const w of [
      ...this.myWorlds(),
      ...this.followedWorlds(),
      ...this.communityWorlds(),
    ]) {
      knownMap.set(w.id, w);
    }
    const active = this.activeWorld();
    if (active) {
      knownMap.set(active.id, active);
    }

    const sameOwnerSameName = Array.from(knownMap.values())
      .filter((w) => w.owner_id === world.owner_id && slugify(w.name) === base)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    if (sameOwnerSameName.length <= 1 || sameOwnerSameName[0]?.id === world.id) {
      return base;
    }
    return `${base}-${world.id.slice(0, 6).toLowerCase()}`;
  }

  /**
   * Returns a clean URL slug for a Page inside the active World (e.g. "lord-cassian").
   */
  pageSlug(page: WorldPageRecord): string {
    const base = slugify(page.title);
    const sameTitlePages = this.activeWorldPages()
      .filter((p) => slugify(p.title) === base)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    if (sameTitlePages.length <= 1 || sameTitlePages[0]?.id === page.id) {
      return base;
    }
    return `${base}-${page.id.slice(0, 6).toLowerCase()}`;
  }

  worldRouteCommands(world: WorldRecord): string[] {
    return ['/worlds', this.worldOwnerUsername(world), this.worldSlug(world)];
  }

  pageRouteCommands(world: WorldRecord, page: WorldPageRecord): string[] {
    return [
      '/worlds',
      this.worldOwnerUsername(world),
      this.worldSlug(world),
      'pages',
      this.pageSlug(page),
    ];
  }

  matchesActiveWorld(worldParam: string, ownerParam?: string | null): boolean {
    const active = this.activeWorld();
    if (!active || !worldParam) return false;
    const normWorld = worldParam.trim().toLowerCase();
    const normOwner = (ownerParam ?? '').trim().toLowerCase().replace(/^@/, '');

    if (active.id.toLowerCase() === normWorld) {
      return true;
    }

    if (normOwner && this.worldOwnerUsername(active) !== normOwner) {
      return false;
    }

    return (
      this.worldSlug(active).toLowerCase() === normWorld ||
      `${slugify(active.name)}-${active.id.slice(0, 6).toLowerCase()}` === normWorld ||
      slugify(active.name) === normWorld
    );
  }

  /**
   * Resolves a page from currently loaded pages in memory (by UUID, slug, or shortId suffix).
   */
  resolvePageFromParam(pageParam: string): WorldPageRecord | undefined {
    const norm = (pageParam ?? '').trim().toLowerCase();
    if (!norm) return undefined;
    const pages = this.activeWorldPages();

    const byId = pages.find((p) => p.id.toLowerCase() === norm);
    if (byId) return byId;

    const byExactSlug = pages.find((p) => this.pageSlug(p).toLowerCase() === norm);
    if (byExactSlug) return byExactSlug;

    const byBaseSlug = pages.find((p) => (p.slug || slugify(p.title)) === norm);
    if (byBaseSlug) return byBaseSlug;

    const suffixMatch = norm.match(/-([0-9a-f]{6,8})$/);
    if (suffixMatch) {
      const shortId = suffixMatch[1];
      return pages.find((p) => p.id.toLowerCase().startsWith(shortId));
    }

    return undefined;
  }

  /**
   * Fetches Category Counts from the database via `get_world_category_counts(p_world_id)` RPC,
   * with a graceful fallback if the migration hasn't been executed yet.
   */
  private async fetchCategorySummaries(worldId: string): Promise<CategorySummary[]> {
    const rpcRes = await this.supabase.rpc('get_world_category_counts', {
      p_world_id: worldId,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return (rpcRes.data as { category: string; page_count: number | string }[]).map((row) => ({
        category: (row.category || 'Uncategorized').trim(),
        count: Number(row.page_count) || 0,
      }));
    }

    // Fallback if RPC isn't installed in Supabase yet: fetch only the `category` column
    const fallbackRes = await this.supabase
      .from('world_pages')
      .select('category')
      .eq('world_id', worldId);

    const countMap = new Map<string, number>();
    for (const row of (fallbackRes.data ?? []) as { category?: string }[]) {
      const cat = (row.category || 'Uncategorized').trim();
      countMap.set(cat, (countMap.get(cat) ?? 0) + 1);
    }

    return Array.from(countMap.entries()).map(([category, count]) => ({
      category,
      count,
    }));
  }

  /**
   * Lazy-loads the first batch of pages for a Category when the user expands it in the sidebar!
   * Results are cached in `categoryPagesState` so closing & re-opening the category is instant.
   */
  async ensureCategoryLoaded(
    category: string,
    batchSize = CATEGORY_PAGE_BATCH_SIZE
  ): Promise<void> {
    const activeWorld = this.activeWorld();
    const key = (category ?? '').trim();
    if (!activeWorld || !key) return;

    const existingSlice = this.categoryPagesState()[key];
    if (existingSlice?.hasLoaded || existingSlice?.isLoading) {
      return;
    }

    const totalForCategory =
      this.categorySummaries().find((c) => c.category === key)?.count ?? 0;

    this.patchState(
      (s) => ({
        categoryPagesState: {
          ...s.categoryPagesState,
          [key]: {
            pages: existingSlice?.pages ?? [],
            isLoading: true,
            hasLoaded: false,
            hasMore: false,
          },
        },
      }),
      `Lazy Load Category (${key})`
    );

    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', activeWorld.id)
      .eq('category', key)
      .order('updated_at', { ascending: false })
      .range(0, batchSize - 1);

    const isOwner = activeWorld.owner_id === this.auth.user()?.id;
    const fetchedPages = ((res.data ?? []) as Partial<WorldPageRecord>[])
      .map((p) => this.mapRawPage(p, false))
      .filter((p) => isOwner || !p.is_draft);

    this.patchState(
      (s) => ({
        activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, fetchedPages),
        categoryPagesState: {
          ...s.categoryPagesState,
          [key]: {
            pages: fetchedPages,
            isLoading: false,
            hasLoaded: true,
            hasMore: fetchedPages.length < totalForCategory,
          },
        },
      }),
      `Category Loaded (${key}: ${fetchedPages.length}/${totalForCategory})`
    );
  }

  /**
   * Loads the next paginated batch of pages inside an expanded Category when the user clicks "+ Load more...".
   */
  async loadMoreInCategory(
    category: string,
    batchSize = CATEGORY_PAGE_BATCH_SIZE
  ): Promise<void> {
    const activeWorld = this.activeWorld();
    const key = (category ?? '').trim();
    if (!activeWorld || !key) return;

    const currentSlice = this.categoryPagesState()[key];
    if (!currentSlice || currentSlice.isLoading) return;

    const offset = currentSlice.pages.length;
    const totalForCategory =
      this.categorySummaries().find((c) => c.category === key)?.count ?? offset;

    this.patchState(
      (s) => ({
        categoryPagesState: {
          ...s.categoryPagesState,
          [key]: {
            ...currentSlice,
            isLoading: true,
          },
        },
      }),
      `Load More in Category (${key}, offset ${offset})`
    );

    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', activeWorld.id)
      .eq('category', key)
      .order('updated_at', { ascending: false })
      .range(offset, offset + batchSize - 1);

    const isOwner = activeWorld.owner_id === this.auth.user()?.id;
    const nextBatch = ((res.data ?? []) as Partial<WorldPageRecord>[])
      .map((p) => this.mapRawPage(p, false))
      .filter((p) => isOwner || !p.is_draft);

    const combined = [...currentSlice.pages];
    const seenIds = new Set(combined.map((p) => p.id));
    for (const p of nextBatch) {
      if (!seenIds.has(p.id)) {
        combined.push(p);
      }
    }

    this.patchState(
      (s) => ({
        activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, nextBatch),
        categoryPagesState: {
          ...s.categoryPagesState,
          [key]: {
            pages: combined,
            isLoading: false,
            hasLoaded: true,
            hasMore: combined.length < totalForCategory && nextBatch.length > 0,
          },
        },
      }),
      `Category Page Appended (${key}: ${combined.length}/${totalForCategory})`
    );
  }

  /**
   * Server-side search for the Sidebar Filter so users can search across 10,000+ pages
   * even when categories are collapsed / not yet loaded in memory.
   */
  async searchSidebarPages(rawQuery: string): Promise<void> {
    const activeWorld = this.activeWorld();
    const clean = (rawQuery ?? '').trim().replace(/[%_]/g, '');
    if (!activeWorld || !clean) {
      this.patchState(
        { sidebarSearchResults: null, isSearchingSidebar: false },
        'Clear Sidebar Search'
      );
      return;
    }

    this.patchState({ isSearchingSidebar: true }, `Search Sidebar (${clean})`);

    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', activeWorld.id)
      .or(`title.ilike.%${clean}%,category.ilike.%${clean}%,subtitle.ilike.%${clean}%`)
      .order('updated_at', { ascending: false })
      .limit(40);

    const isOwner = activeWorld.owner_id === this.auth.user()?.id;
    const matches = ((res.data ?? []) as Partial<WorldPageRecord>[])
      .map((p) => this.mapRawPage(p, false))
      .filter((p) => isOwner || !p.is_draft);

    this.patchState(
      (s) => ({
        activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, matches),
        sidebarSearchResults: matches,
        isSearchingSidebar: false,
      }),
      `Sidebar Search Results (${matches.length})`
    );
  }

  /**
   * Server-side search for internal Wiki Link pickers (Infobox & Rich Text Editor)
   * so any page in a massive world can be linked on demand.
   */
  async searchPagesForWikiLink(rawQuery: string): Promise<WorldPageRecord[]> {
    const activeWorld = this.activeWorld();
    const clean = (rawQuery ?? '').trim().replace(/[%_]/g, '');
    if (!activeWorld || !clean) {
      return this.activeWorldPages().slice(0, 10);
    }

    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', activeWorld.id)
      .or(`title.ilike.%${clean}%,category.ilike.%${clean}%`)
      .order('updated_at', { ascending: false })
      .limit(15);

    const isOwner = activeWorld.owner_id === this.auth.user()?.id;
    const matches = ((res.data ?? []) as Partial<WorldPageRecord>[])
      .map((p) => this.mapRawPage(p, false))
      .filter((p) => isOwner || !p.is_draft);

    if (matches.length > 0) {
      this.patchState(
        (s) => ({
          activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, matches),
        }),
        'Wiki Link Search Cache Updated'
      );
    }

    return matches;
  }

  async loadWorldById(
    worldParam: string,
    initialPageParam?: string | null,
    ownerParam?: string | null
  ): Promise<void> {
    const cleanParam = (worldParam ?? '').trim();
    const norm = cleanParam.toLowerCase();
    const cleanOwner = (ownerParam ?? '').trim().toLowerCase().replace(/^@/, '');

    this.patchState(
      {
        isLoading: true,
        isLoadingSidebar: true,
        isLoadingPage: Boolean(initialPageParam),
        error: null,
        activePageId: null,
        activePageSecrets: [],
        sidebarSearchResults: null,
        isSearchingSidebar: false,
      },
      `Load World (${cleanOwner ? `${cleanOwner}/` : ''}${cleanParam})`
    );

    let resolvedWorld: WorldRecord | null = null;
    let worldErr: string | null = null;

    if (isUuid(cleanParam)) {
      const worldRes = await this.supabase
        .from('worlds')
        .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
        .eq('id', cleanParam)
        .maybeSingle();

      if (worldRes.error) {
        worldErr = worldRes.error.message;
      } else {
        resolvedWorld = (worldRes.data as WorldRecord | null) ?? null;
      }
    } else {
      const worldsRes = await this.supabase
        .from('worlds')
        .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
        .order('created_at', { ascending: true });

      if (worldsRes.error) {
        worldErr = worldsRes.error.message;
      } else {
        const allWorlds = (worldsRes.data ?? []) as WorldRecord[];
        const userId = this.auth.user()?.id;

        if (cleanOwner) {
          // STAGE 1: Live GitHub-style lookup (`/worlds/:username/:worldSlug`)
          const ownerWorlds = allWorlds.filter(
            (w) => this.worldOwnerUsername(w) === cleanOwner
          );

          resolvedWorld =
            ownerWorlds.find(
              (w) => `${slugify(w.name)}-${w.id.slice(0, 6).toLowerCase()}` === norm
            ) ??
            ownerWorlds.find((w) => (w.slug || slugify(w.name)) === norm) ??
            null;

          // STAGE 2: Query `world_slug_redirects` table
          if (!resolvedWorld) {
            const exactRedirectRes = await this.supabase
              .from('world_slug_redirects')
              .select('world_id')
              .ilike('old_username', cleanOwner)
              .ilike('old_world_slug', norm)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            const exactWorldId = !exactRedirectRes.error ? exactRedirectRes.data?.world_id : null;
            if (exactWorldId) {
              resolvedWorld = allWorlds.find((w) => w.id === exactWorldId) ?? null;
            }
          }

          // STAGE 2B: Chained handle/world rename fallback
          if (!resolvedWorld) {
            const byOldOwnerRes = await this.supabase
              .from('world_slug_redirects')
              .select('world_id')
              .ilike('old_username', cleanOwner)
              .order('created_at', { ascending: false });

            if (!byOldOwnerRes.error && byOldOwnerRes.data?.length) {
              const candidateWorldIds = new Set(byOldOwnerRes.data.map((r) => r.world_id));
              const ownerIdFromHistory = allWorlds.find((w) => candidateWorldIds.has(w.id))?.owner_id;
              if (ownerIdFromHistory) {
                resolvedWorld =
                  allWorlds.find(
                    (w) => w.owner_id === ownerIdFromHistory && (w.slug || slugify(w.name)) === norm
                  ) ?? null;
              }
            }
          }
        }

        // STAGE 3: Bare `/worlds/:worldSlug` or short-ID suffix fallback
        if (!resolvedWorld) {
          resolvedWorld =
            allWorlds.find(
              (w) => `${slugify(w.name)}-${w.id.slice(0, 6).toLowerCase()}` === norm
            ) ?? null;
        }

        if (!resolvedWorld && !cleanOwner) {
          const matchingByName = allWorlds.filter((w) => (w.slug || slugify(w.name)) === norm);
          resolvedWorld =
            matchingByName.find((w) => w.owner_id === userId) ?? matchingByName[0] ?? null;
        }

        if (!resolvedWorld && !cleanOwner) {
          const bareRedirectRes = await this.supabase
            .from('world_slug_redirects')
            .select('world_id')
            .ilike('old_world_slug', norm)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          const bareWorldId = !bareRedirectRes.error ? bareRedirectRes.data?.world_id : null;
          if (bareWorldId) {
            resolvedWorld = allWorlds.find((w) => w.id === bareWorldId) ?? null;
          }
        }

        if (!resolvedWorld) {
          const suffixMatch = norm.match(/-([0-9a-f]{6,8})$/);
          if (suffixMatch) {
            const shortId = suffixMatch[1];
            resolvedWorld =
              allWorlds.find((w) => w.id.toLowerCase().startsWith(shortId)) ?? null;
          }
        }
      }
    }

    if (worldErr || !resolvedWorld) {
      const msg = worldErr ?? 'World not found or access denied.';
      this.patchState(
        {
          activeWorld: null,
          activeWorldPages: [],
          categorySummaries: [],
          categoryPagesState: {},
          activeWorldMembers: [],
          isLoading: false,
          isLoadingSidebar: false,
          isLoadingPage: false,
          error: msg,
        },
        'Load World Failed'
      );
      return;
    }

    // Put activeWorld in state immediately while category counts, recent pages & members finish loading
    this.patchState(
      {
        activeWorld: resolvedWorld,
        activeWorldPages: [],
        categorySummaries: [],
        categoryPagesState: {},
      },
      'World Header Resolved'
    );

    const isOwner = resolvedWorld.owner_id === this.auth.user()?.id;

    // Fetch in parallel:
    // 1. Category Summary Counts (returns ~10 rows even for 50,000-page worlds)
    // 2. Top 8 Recent Pages (for Sidebar "RECENT PAGES" & World Overview preview)
    // 3. All Draft Pages (for the World Owner's Sidebar "DRAFTS" list)
    const [summaries, recentPagesRes, draftsRes] = await Promise.all([
      this.fetchCategorySummaries(resolvedWorld.id),
      this.supabase
        .from('world_pages')
        .select(LIGHTWEIGHT_PAGE_COLUMNS)
        .eq('world_id', resolvedWorld.id)
        .order('updated_at', { ascending: false })
        .limit(8),
      isOwner
        ? this.supabase
            .from('world_pages')
            .select(LIGHTWEIGHT_PAGE_COLUMNS)
            .eq('world_id', resolvedWorld.id)
            .contains('tags', [DRAFT_TAG_MARKER])
            .order('updated_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const mappedRecent = ((recentPagesRes.data ?? []) as Partial<WorldPageRecord>[])
      .map((p) => this.mapRawPage(p, false))
      .filter((p) => isOwner || !p.is_draft);

    const mappedDrafts = isOwner
      ? ((draftsRes.data ?? []) as Partial<WorldPageRecord>[]).map((p) =>
          this.mapRawPage(p, false)
        )
      : [];

    const recentPages: WorldPageRecord[] = this.mergePagesIntoCache(
      mappedRecent,
      mappedDrafts
    );

    // Resolve World Members from `worlds.member_ids` (and any recent page `trusted_user_ids`)
    const rawMemberIds = (resolvedWorld.member_ids ?? []).filter(
      (id) => Boolean(id) && id !== resolvedWorld!.owner_id
    );
    const memberIdSet = new Set<string>(rawMemberIds);
    for (const p of recentPages) {
      for (const uid of p.trusted_user_ids ?? []) {
        if (uid && uid !== resolvedWorld.owner_id) {
          memberIdSet.add(uid);
        }
      }
    }

    let resolvedMembers: UserProfile[] = [];
    if (memberIdSet.size > 0) {
      const membersRes = await this.supabase
        .from('profiles')
        .select('*')
        .in('id', Array.from(memberIdSet));
      resolvedMembers = ((membersRes.data ?? []) as UserProfile[]).sort((a, b) =>
        a.display_name.localeCompare(b.display_name)
      );

      // Self-healing cleanup: if any UUID in `worlds.member_ids` no longer exists in `public.profiles`
      // (e.g. a user account was deleted in Supabase Auth), automatically prune the stale UUID!
      const validProfileIds = new Set(resolvedMembers.map((m) => m.id));
      const hasOrphanedMemberId = rawMemberIds.some((id) => !validProfileIds.has(id));
      if (hasOrphanedMemberId && resolvedWorld.owner_id === this.auth.user()?.id) {
        const cleanedMemberIds = Array.from(validProfileIds);
        resolvedWorld = { ...resolvedWorld, member_ids: cleanedMemberIds };
        void this.supabase
          .from('worlds')
          .update({ member_ids: cleanedMemberIds })
          .eq('id', resolvedWorld.id);
      }
    }

    this.patchState(
      {
        activeWorld: resolvedWorld,
        activeWorldPages: recentPages,
        categorySummaries: summaries,
        categoryPagesState: {},
        activeWorldMembers: resolvedMembers,
        activeWorldPendingInvites: [],
        isLoading: false,
        isLoadingSidebar: false,
        error: null,
      },
      'World, Category Summaries & Members Loaded'
    );

    if (resolvedWorld.owner_id === this.auth.user()?.id) {
      void this.loadActiveWorldPendingInvites(resolvedWorld.id);
    }
    if (!this.hasLoadedDashboard()) {
      void this.loadIncomingDirectInvites();
    }

    if (initialPageParam) {
      await this.selectPage(initialPageParam);
    }
  }

  /**
   * Loads pending direct `@username` invitations sent by the World Owner for `worldId`.
   */
  async loadActiveWorldPendingInvites(worldId: string): Promise<void> {
    const res = await this.supabase
      .from('world_member_invites')
      .select('id, world_id, invited_user_id, role, created_at')
      .eq('world_id', worldId)
      .order('created_at', { ascending: false });

    if (res.error || !res.data) {
      return;
    }

    const rawInvites = res.data as {
      id: string;
      world_id: string;
      invited_user_id: string;
      role: string;
      created_at: string;
    }[];

    if (rawInvites.length === 0) {
      this.patchState({ activeWorldPendingInvites: [] }, 'No Outgoing World Invites');
      return;
    }

    const userIds = Array.from(new Set(rawInvites.map((i) => i.invited_user_id)));
    const profilesRes = await this.supabase
      .from('profiles')
      .select('*')
      .in('id', userIds);

    const profileMap = new Map<string, UserProfile>(
      ((profilesRes.data ?? []) as UserProfile[]).map((p) => [p.id, p])
    );

    const resolvedInvites: OutgoingWorldInvite[] = rawInvites
      .map((inv) => ({
        id: inv.id,
        world_id: inv.world_id,
        invited_user_id: inv.invited_user_id,
        role: (inv.role === 'trusted' ? 'trusted' : 'member') as 'member' | 'trusted',
        created_at: inv.created_at,
        invited_user: profileMap.get(inv.invited_user_id),
      }))
      .filter((inv) => Boolean(inv.invited_user));

    this.patchState(
      { activeWorldPendingInvites: resolvedInvites },
      `Outgoing World Invites Loaded (${resolvedInvites.length})`
    );
  }

  /**
   * Resolves a page by URL parameter directly from Supabase if it isn't in the local cache yet!
   */
  private async fetchPageByRouteParamFromServer(
    worldId: string,
    pageParam: string
  ): Promise<WorldPageRecord | null> {
    const norm = (pageParam ?? '').trim().toLowerCase();
    if (!norm) return null;

    // 1. Direct UUID lookup
    if (isUuid(norm)) {
      const byUuidRes = await this.supabase
        .from('world_pages')
        .select('*')
        .eq('world_id', worldId)
        .eq('id', norm)
        .maybeSingle();
      if (byUuidRes.data) {
        return this.mapRawPage(byUuidRes.data as WorldPageRecord, true);
      }
    }

    // 2. Indexed `slug` column lookup (`WHERE world_id = $1 AND slug = $2`)
    const bySlugRes = await this.supabase
      .from('world_pages')
      .select('*')
      .eq('world_id', worldId)
      .eq('slug', norm)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!bySlugRes.error && bySlugRes.data) {
      return this.mapRawPage(bySlugRes.data as WorldPageRecord, true);
    }

    // 3. Fallback title ILIKE match (if `slug` column migration hasn't been run yet)
    const titleGuess = norm.replace(/-/g, '%');
    const byTitleRes = await this.supabase
      .from('world_pages')
      .select('*')
      .eq('world_id', worldId)
      .ilike('title', `%${titleGuess}%`)
      .order('created_at', { ascending: true })
      .limit(10);

    if (byTitleRes.data?.length) {
      const exactMatch = (byTitleRes.data as WorldPageRecord[]).find(
        (p) =>
          slugify(p.title) === norm ||
          `${slugify(p.title)}-${p.id.slice(0, 6).toLowerCase()}` === norm
      );
      if (exactMatch) {
        return this.mapRawPage(exactMatch, true);
      }
    }

    // 4. Check `page_slug_redirects` table in case the page title was renamed
    const pageRedirectRes = await this.supabase
      .from('page_slug_redirects')
      .select('page_id')
      .eq('world_id', worldId)
      .ilike('old_page_slug', norm)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const redirectedPageId = !pageRedirectRes.error ? pageRedirectRes.data?.page_id : null;
    if (redirectedPageId) {
      const targetRes = await this.supabase
        .from('world_pages')
        .select('*')
        .eq('id', redirectedPageId)
        .maybeSingle();
      if (targetRes.data) {
        return this.mapRawPage(targetRes.data as WorldPageRecord, true);
      }
    }

    return null;
  }

  async selectPage(pageParam: string | null): Promise<void> {
    if (!pageParam) {
      this.patchState(
        { activePageId: null, activePageSecrets: [], isLoadingPage: false },
        'Select World Overview'
      );
      return;
    }

    const activeWorld = this.activeWorld();
    if (!activeWorld) return;

    // 1. Check in-memory cache first
    let existing = this.resolvePageFromParam(pageParam);

    // 2. If not in memory yet (because its category hasn't been opened yet), resolve directly from Supabase!
    if (!existing) {
      this.patchState({ isLoadingPage: true }, `Resolve Page Route (${pageParam})`);
      const fetched = await this.fetchPageByRouteParamFromServer(activeWorld.id, pageParam);
      if (fetched) {
        existing = fetched;
        this.patchState(
          (s) => ({
            activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, [fetched]),
          }),
          `Resolved Page from Server (${fetched.title})`
        );
      }
    }

    if (!existing || (!this.isActiveWorldOwner() && existing.is_draft)) {
      this.patchState(
        { activePageId: null, activePageSecrets: [], isLoadingPage: false },
        'Page Not Found in World'
      );
      return;
    }

    const pageId = existing.id;
    const categoryKey = (existing.category || 'Uncategorized').trim();

    // Ensure the active page's category is lazy-loaded in the background so the sidebar shows its siblings
    void this.ensureCategoryLoaded(categoryKey);

    if (this.activePageId() === pageId && existing.hasLoadedBody) {
      this.patchState({ isLoadingPage: false }, 'Page Already Active & Loaded');
      return;
    }

    const needsBodyFetch = !existing.hasLoadedBody;

    this.patchState(
      { activePageId: pageId, activePageSecrets: [], isLoadingPage: needsBodyFetch },
      `Select Page (${existing.title})`
    );

    const [pageBodyRes, secretsRes] = await Promise.all([
      needsBodyFetch
        ? this.supabase.from('world_pages').select('*').eq('id', pageId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      this.supabase
        .from('world_page_secrets')
        .select('*')
        .eq('page_id', pageId)
        .order('created_at', { ascending: true }),
    ]);

    this.patchState((s) => {
      const fullRow = pageBodyRes.data
        ? this.mapRawPage(pageBodyRes.data as WorldPageRecord, true)
        : null;
      const updatedPages = fullRow
        ? this.mergePagesIntoCache(s.activeWorldPages, [fullRow])
        : s.activeWorldPages;

      return {
        activeWorldPages: updatedPages,
        activePageSecrets: (secretsRes.data ?? []) as PageSecretBlock[],
        isLoadingPage: false,
      };
    }, 'Page Body & Secrets Loaded');
  }

  /**
   * Fetches a user's visible Worlds and lightweight metadata for their visible Pages for `/users/:username`.
   */
  async fetchProfileWorldsAndRecentPages(ownerId: string): Promise<{
    worlds: WorldRecord[];
    pages: { page: WorldPageRecord; world: WorldRecord }[];
  }> {
    const worldsRes = await this.supabase
      .from('worlds')
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false });

    const worlds = (worldsRes.data ?? []) as WorldRecord[];
    if (worlds.length === 0) {
      return { worlds: [], pages: [] };
    }

    const worldMap = new Map<string, WorldRecord>(worlds.map((w) => [w.id, w]));
    const worldIds = worlds.map((w) => w.id);

    const pagesRes = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .in('world_id', worldIds)
      .order('updated_at', { ascending: false });

    const pages = ((pagesRes.data ?? []) as Partial<WorldPageRecord>[])
      .map((raw) => this.mapRawPage(raw, false))
      .filter((page) => !page.is_draft)
      .map((page) => ({
        page,
        world: worldMap.get(page.world_id)!,
      }))
      .filter((item) => Boolean(item.world));

    return { worlds, pages };
  }

  async updateWorldOverview(
    worldId: string,
    updates: {
      name: string;
      tagline: string;
      system: string;
      overview: string;
      is_public: boolean;
      allow_member_page_creation?: boolean;
    }
  ): Promise<boolean> {
    this.patchState({ isLoading: true, error: null }, 'Update World Overview');

    const basePayload = {
      name: updates.name.trim(),
      tagline: updates.tagline.trim(),
      system: updates.system.trim(),
      overview: updates.overview.trim(),
      is_public: updates.is_public,
      updated_at: new Date().toISOString(),
    };

    const payloadWithMemberCreation =
      updates.allow_member_page_creation !== undefined
        ? { ...basePayload, allow_member_page_creation: updates.allow_member_page_creation }
        : basePayload;

    let { data, error } = await this.supabase
      .from('worlds')
      .update(payloadWithMemberCreation)
      .eq('id', worldId)
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .single();

    if (error && error.message.includes('allow_member_page_creation')) {
      const retry = await this.supabase
        .from('worlds')
        .update(basePayload)
        .eq('id', worldId)
        .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            allow_member_page_creation: Boolean(updates.allow_member_page_creation),
          }
        : null;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Could not save world changes.';
      this.patchState({ isLoading: false, error: msg }, 'Update World Failed');
      this.toast.error(msg);
      return false;
    }

    this.patchState({ activeWorld: data as WorldRecord, isLoading: false }, 'World Updated');
    this.toast.info('World settings saved.');
    return true;
  }

  async addWorldMember(
    member: UserProfile,
    role: 'member' | 'trusted' = 'member'
  ): Promise<boolean> {
    const active = this.activeWorld();
    const userId = this.auth.user()?.id;
    if (!active || !userId || !this.isActiveWorldOwner()) return false;
    if (member.id === active.owner_id) {
      this.toast.info(`@${member.username} is already the owner of this World.`);
      return false;
    }

    const existingMembers = this.activeWorldMembers();
    if (existingMembers.some((m) => m.id === member.id)) {
      this.toast.info(`@${member.username} is already a member of this World.`);
      return false;
    }

    const existingInvite = this.activeWorldPendingInvites().find(
      (inv) => inv.invited_user_id === member.id
    );
    if (existingInvite) {
      if (existingInvite.role !== role) {
        return this.updatePendingInviteRole(existingInvite.id, role);
      }
      this.toast.info(
        `@${member.username} already has a pending invitation to ${active.name}.`
      );
      return false;
    }

    const { data, error } = await this.supabase
      .from('world_member_invites')
      .upsert(
        {
          world_id: active.id,
          invited_user_id: member.id,
          invited_by: userId,
          role,
        },
        { onConflict: 'world_id,invited_user_id' }
      )
      .select('id, world_id, invited_user_id, role, created_at')
      .single();

    if (error || !data) {
      this.toast.error(
        error?.message ||
          'Could not send invitation. Please re-run the latest SQL migration in Supabase.'
      );
      return false;
    }

    const createdInvite: OutgoingWorldInvite = {
      id: data.id as string,
      world_id: data.world_id as string,
      invited_user_id: data.invited_user_id as string,
      role: (data.role === 'trusted' ? 'trusted' : 'member') as 'member' | 'trusted',
      created_at: data.created_at as string,
      invited_user: member,
    };

    this.patchState(
      (s) => ({
        activeWorldPendingInvites: [
          createdInvite,
          ...s.activeWorldPendingInvites.filter((i) => i.id !== createdInvite.id),
        ],
      }),
      `Sent World Invite (@${member.username}, ${role})`
    );

    const roleLabel = role === 'trusted' ? 'Trusted Player' : 'Member';
    this.toast.info(
      `Invitation sent to ${member.display_name} (@${member.username}) as ${roleLabel}! They will join once they accept.`
    );
    return true;
  }

  async updatePendingInviteRole(
    inviteId: string,
    role: 'member' | 'trusted'
  ): Promise<boolean> {
    const active = this.activeWorld();
    if (!active || !this.isActiveWorldOwner()) return false;

    const target = this.activeWorldPendingInvites().find((i) => i.id === inviteId);
    if (!target || target.role === role) return true;

    this.patchState(
      (s) => ({
        activeWorldPendingInvites: s.activeWorldPendingInvites.map((inv) =>
          inv.id === inviteId ? { ...inv, role } : inv
        ),
      }),
      `Update Pending Invite Role (${inviteId} -> ${role})`
    );

    const { error } = await this.supabase
      .from('world_member_invites')
      .update({ role })
      .eq('id', inviteId);

    if (error) {
      this.toast.error(error.message);
      return false;
    }

    if (target.invited_user) {
      const roleLabel = role === 'trusted' ? 'Trusted Player' : 'Member';
      this.toast.info(
        `Updated pending invite for @${target.invited_user.username} to ${roleLabel}.`
      );
    }
    return true;
  }

  async cancelWorldInvite(inviteId: string): Promise<void> {
    const active = this.activeWorld();
    if (!active || !this.isActiveWorldOwner()) return;

    const target = this.activeWorldPendingInvites().find((i) => i.id === inviteId);

    this.patchState(
      (s) => ({
        activeWorldPendingInvites: s.activeWorldPendingInvites.filter(
          (inv) => inv.id !== inviteId
        ),
      }),
      `Cancel World Invite (${inviteId})`
    );

    const { error } = await this.supabase
      .from('world_member_invites')
      .delete()
      .eq('id', inviteId);

    if (error) {
      this.toast.error(error.message);
      return;
    }

    if (target?.invited_user) {
      this.toast.info(
        `Cancelled pending invitation for @${target.invited_user.username}.`
      );
    }
  }

  async updateWorldMemberRole(
    memberId: string,
    role: 'member' | 'trusted'
  ): Promise<boolean> {
    const active = this.activeWorld();
    if (!active || !this.isActiveWorldOwner()) return false;

    const targetMember = this.activeWorldMembers().find((m) => m.id === memberId);
    const existingTrustedIds = active.trusted_member_ids ?? [];
    const isCurrentlyTrusted = existingTrustedIds.includes(memberId);
    const shouldBeTrusted = role === 'trusted';

    if (isCurrentlyTrusted === shouldBeTrusted) return true;

    const nextTrustedIds = shouldBeTrusted
      ? Array.from(new Set([...existingTrustedIds, memberId]))
      : existingTrustedIds.filter((id) => id !== memberId);

    this.patchState(
      (s) => ({
        activeWorld: s.activeWorld
          ? { ...s.activeWorld, trusted_member_ids: nextTrustedIds }
          : null,
        activeWorldPages: s.activeWorldPages.map((p) => ({
          ...p,
          trusted_user_ids: shouldBeTrusted
            ? Array.from(new Set([...(p.trusted_user_ids ?? []), memberId]))
            : (p.trusted_user_ids ?? []).filter((id) => id !== memberId),
        })),
      }),
      `Update Member Role (${memberId} -> ${role})`
    );

    const { error } = await this.supabase
      .from('worlds')
      .update({ trusted_member_ids: nextTrustedIds })
      .eq('id', active.id);

    if (error && !error.message.includes('trusted_member_ids')) {
      this.toast.error(error.message);
      return false;
    }

    await this.syncMemberTrustedClearance(active.id, memberId, shouldBeTrusted);

    if (targetMember) {
      this.toast.info(
        shouldBeTrusted
          ? `Promoted @${targetMember.username} to Trusted Player (can view Secret Notes & private pages).`
          : `Updated @${targetMember.username} to regular Member (Public Wiki only).`
      );
    }
    return true;
  }

  private async syncMemberTrustedClearance(
    worldId: string,
    memberId: string,
    grantClearance: boolean,
    alsoRemovePageEditorAccess = false
  ): Promise<void> {
    const primaryPagesRes = await this.supabase
      .from('world_pages')
      .select('id, trusted_user_ids, editor_user_ids')
      .eq('world_id', worldId);

    let rawPages: {
      id: string;
      trusted_user_ids?: string[];
      editor_user_ids?: string[];
    }[] = (primaryPagesRes.data ?? []) as {
      id: string;
      trusted_user_ids?: string[];
      editor_user_ids?: string[];
    }[];

    if (primaryPagesRes.error && primaryPagesRes.error.message.includes('editor_user_ids')) {
      const fallbackPagesRes = await this.supabase
        .from('world_pages')
        .select('id, trusted_user_ids')
        .eq('world_id', worldId);
      rawPages = (fallbackPagesRes.data ?? []) as {
        id: string;
        trusted_user_ids?: string[];
      }[];
    }

    for (const page of rawPages) {
      const currentTrusted = page.trusted_user_ids ?? [];
      const updatedTrustedIds = grantClearance
        ? Array.from(new Set([...currentTrusted, memberId]))
        : currentTrusted.filter((id) => id !== memberId);

      if (alsoRemovePageEditorAccess && Array.isArray(page.editor_user_ids)) {
        const updatedEditorIds = page.editor_user_ids.filter((id) => id !== memberId);
        await this.supabase
          .from('world_pages')
          .update({
            trusted_user_ids: updatedTrustedIds,
            editor_user_ids: updatedEditorIds,
          })
          .eq('id', page.id);
      } else {
        await this.supabase
          .from('world_pages')
          .update({ trusted_user_ids: updatedTrustedIds })
          .eq('id', page.id);
      }
    }

    const secretsRes = await this.supabase
      .from('world_page_secrets')
      .select('id, trusted_user_ids')
      .eq('world_id', worldId);
    for (const sec of secretsRes.data ?? []) {
      const current = (sec.trusted_user_ids ?? []) as string[];
      const updatedIds = grantClearance
        ? Array.from(new Set([...current, memberId]))
        : current.filter((id) => id !== memberId);
      await this.supabase
        .from('world_page_secrets')
        .update({ trusted_user_ids: updatedIds })
        .eq('id', sec.id);
    }
  }

  async removeWorldMember(memberId: string): Promise<void> {
    const active = this.activeWorld();
    if (!active || !this.isActiveWorldOwner()) return;

    const removed = this.activeWorldMembers().find((m) => m.id === memberId);
    const nextMembers = this.activeWorldMembers().filter((m) => m.id !== memberId);
    const nextMemberIds = nextMembers.map((m) => m.id);
    const nextTrustedIds = (active.trusted_member_ids ?? []).filter((id) => id !== memberId);

    this.patchState(
      (s) => ({
        activeWorldMembers: nextMembers,
        activeWorld: s.activeWorld
          ? {
              ...s.activeWorld,
              member_ids: nextMemberIds,
              trusted_member_ids: nextTrustedIds,
            }
          : null,
        activeWorldPages: s.activeWorldPages.map((p) => ({
          ...p,
          trusted_user_ids: (p.trusted_user_ids ?? []).filter((id) => id !== memberId),
          editor_user_ids: (p.editor_user_ids ?? []).filter((id) => id !== memberId),
        })),
      }),
      `Remove World Member (${memberId})`
    );

    const updateRes = await this.supabase
      .from('worlds')
      .update({
        member_ids: nextMemberIds,
        trusted_member_ids: nextTrustedIds,
      })
      .eq('id', active.id);

    if (updateRes.error && updateRes.error.message.includes('trusted_member_ids')) {
      await this.supabase
        .from('worlds')
        .update({ member_ids: nextMemberIds })
        .eq('id', active.id);
    }

    await this.syncMemberTrustedClearance(active.id, memberId, false, true);

    if (removed) {
      this.toast.info(`Removed @${removed.username} from ${active.name}.`);
    }
  }

  async leaveActiveWorld(): Promise<boolean> {
    const active = this.activeWorld();
    const userId = this.auth.user()?.id;
    if (!active || !userId || this.isActiveWorldOwner()) return false;

    const rpcRes = await this.supabase.rpc('leave_world', { p_world_id: active.id });
    if (rpcRes.error) {
      this.toast.error(
        rpcRes.error.message ||
          'Could not leave world. Please make sure the latest SQL migration has been run.'
      );
      return false;
    }

    const nextMembers = this.activeWorldMembers().filter((m) => m.id !== userId);
    const nextMemberIds = (active.member_ids ?? []).filter((id) => id !== userId);
    const nextTrustedIds = (active.trusted_member_ids ?? []).filter((id) => id !== userId);

    this.patchState(
      (s) => ({
        activeWorldMembers: nextMembers,
        activeWorld: s.activeWorld
          ? {
              ...s.activeWorld,
              member_ids: nextMemberIds,
              trusted_member_ids: nextTrustedIds,
            }
          : null,
        activeWorldPages: s.activeWorldPages.filter((p) => !p.is_private),
        activePageSecrets: [],
        hasLoadedDashboard: false,
      }),
      `Left World (${active.name})`
    );

    this.toast.info(`You have left "${active.name}".`);
    return true;
  }

  async createPage(input: {
    worldId: string;
    title: string;
    subtitle: string;
    category: string;
    tags: string[];
    content: string;
    infobox?: InfoboxSection[];
    is_private: boolean;
    is_draft?: boolean;
    editor_user_ids?: string[];
    allow_all_members_edit?: boolean;
    secretHeading?: string;
    secretContent?: string;
  }): Promise<WorldPageRecord | null> {
    const userId = this.auth.user()?.id;
    if (!userId) return null;

    const cleanTitle = input.title.trim();
    const cleanCategory = (input.category || 'Note').trim();

    if (cleanTitle.length < 2) {
      this.toast.error('Page title must be at least 2 characters.');
      return null;
    }

    this.patchState({ isLoading: true, error: null }, 'Create World Page');

    const isOwner = this.isActiveWorldOwner();
    const trustedMemberIds = this.activeWorld()?.trusted_member_ids ?? [];
    const effectiveIsDraft = Boolean(isOwner && input.is_draft);
    const effectiveIsPrivate = Boolean(
      (isOwner && input.is_private) || this.isRichTextEmpty(input.content)
    );
    const effectiveEditorIds = isOwner
      ? Array.from(new Set(input.editor_user_ids ?? []))
      : [userId];
    const effectiveAllowAllEdit = isOwner ? Boolean(input.allow_all_members_edit) : false;
    const encodedTags = this.encodePageTags(input.tags, effectiveIsDraft);

    const basePayload = {
      world_id: input.worldId,
      creator_id: userId,
      title: cleanTitle,
      subtitle: input.subtitle.trim(),
      category: cleanCategory,
      tags: encodedTags,
      content: input.content.trim(),
      is_private: effectiveIsPrivate,
      trusted_user_ids: trustedMemberIds,
    };

    const fullPayload = {
      ...basePayload,
      infobox: input.infobox ?? [],
      editor_user_ids: effectiveEditorIds,
      allow_all_members_edit: effectiveAllowAllEdit,
      is_draft: effectiveIsDraft,
    };

    let { data, error } = await this.supabase
      .from('world_pages')
      .insert(fullPayload)
      .select('*')
      .single();

    if (error && error.message.includes('is_draft')) {
      const retry = await this.supabase
        .from('world_pages')
        .insert({
          ...basePayload,
          infobox: input.infobox ?? [],
          editor_user_ids: effectiveEditorIds,
          allow_all_members_edit: effectiveAllowAllEdit,
        })
        .select('*')
        .single();
      data = retry.data ? { ...retry.data, is_draft: effectiveIsDraft } : null;
      error = retry.error;
    }

    if (
      error &&
      (error.message.includes('editor_user_ids') ||
        error.message.includes('allow_all_members_edit'))
    ) {
      const retry = await this.supabase
        .from('world_pages')
        .insert({ ...basePayload, infobox: input.infobox ?? [] })
        .select('*')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            editor_user_ids: effectiveEditorIds,
            allow_all_members_edit: effectiveAllowAllEdit,
            is_draft: effectiveIsDraft,
          }
        : null;
      error = retry.error;
    }

    if (error && error.message.includes('infobox')) {
      const retry = await this.supabase
        .from('world_pages')
        .insert(basePayload)
        .select('*')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            infobox: input.infobox ?? [],
            editor_user_ids: effectiveEditorIds,
            allow_all_members_edit: effectiveAllowAllEdit,
            is_draft: effectiveIsDraft,
          }
        : null;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Failed to create page.';
      this.patchState({ isLoading: false, error: msg }, 'Create Page Failed');
      this.toast.error(msg);
      return null;
    }

    const createdPage = this.mapRawPage(data as WorldPageRecord, true);
    const secrets: PageSecretBlock[] = [];

    if (isOwner && !this.isRichTextEmpty(input.secretContent)) {
      const { data: secretRow } = await this.supabase
        .from('world_page_secrets')
        .insert({
          page_id: createdPage.id,
          world_id: input.worldId,
          creator_id: userId,
          heading: input.secretHeading?.trim() || 'Secret Notes',
          content: (input.secretContent ?? '').trim(),
          trusted_user_ids: trustedMemberIds,
        })
        .select('*')
        .single();

      if (secretRow) {
        secrets.push(secretRow as PageSecretBlock);
      }
    }

    this.patchState(
      (s) => {
        const catKey = createdPage.category;
        const existingSummary = s.categorySummaries.find((c) => c.category === catKey);
        const nextSummaries = existingSummary
          ? s.categorySummaries.map((c) =>
              c.category === catKey ? { ...c, count: c.count + 1 } : c
            )
          : [...s.categorySummaries, { category: catKey, count: 1 }];

        const existingSlice = s.categoryPagesState[catKey];
        const nextCategoryState = existingSlice
          ? {
              ...s.categoryPagesState,
              [catKey]: {
                ...existingSlice,
                pages: [createdPage, ...existingSlice.pages],
              },
            }
          : s.categoryPagesState;

        return {
          activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, [createdPage]),
          categorySummaries: nextSummaries,
          categoryPagesState: nextCategoryState,
          activePageId: createdPage.id,
          activePageSecrets: secrets,
          isLoading: false,
        };
      },
      `Page Created (${createdPage.category}: ${createdPage.title})`
    );

    this.toast.info(
      createdPage.is_draft
        ? `Saved "${createdPage.title}" as a Draft (visible only to you until published).`
        : `${createdPage.category} "${createdPage.title}" published.`
    );
    return createdPage;
  }

  async updatePage(
    pageId: string,
    updates: {
      title: string;
      subtitle: string;
      category: string;
      tags: string[];
      content: string;
      infobox?: InfoboxSection[];
      is_private: boolean;
      is_draft?: boolean;
      editor_user_ids?: string[];
      allow_all_members_edit?: boolean;
      secretContent?: string;
    }
  ): Promise<boolean> {
    const userId = this.auth.user()?.id;
    const worldId = this.activeWorld()?.id;
    if (!userId || !worldId) return false;

    const oldPage = this.activeWorldPages().find((p) => p.id === pageId);
    const oldCategory = (oldPage?.category || 'Note').trim();
    const newCategory = (updates.category || 'Note').trim();
    const wasDraft = Boolean(oldPage?.is_draft);

    this.patchState({ isLoading: true, error: null }, 'Update World Page');

    const isOwner = this.isActiveWorldOwner();
    const trustedMemberIds = this.activeWorld()?.trusted_member_ids ?? [];
    const effectiveIsDraft = isOwner
      ? updates.is_draft !== undefined
        ? Boolean(updates.is_draft)
        : Boolean(oldPage?.is_draft)
      : false;
    const effectiveIsPrivate = isOwner
      ? Boolean(updates.is_private || this.isRichTextEmpty(updates.content))
      : Boolean(oldPage?.is_private || this.isRichTextEmpty(updates.content));
    const encodedTags = this.encodePageTags(updates.tags, effectiveIsDraft);

    const baseUpdates: Record<string, unknown> = {
      title: updates.title.trim(),
      subtitle: updates.subtitle.trim(),
      category: newCategory,
      tags: encodedTags,
      content: updates.content.trim(),
      updated_at: new Date().toISOString(),
    };

    if (isOwner) {
      baseUpdates['is_private'] = effectiveIsPrivate;
    }

    const permissionUpdates: Record<string, unknown> = {};
    if (isOwner && updates.editor_user_ids !== undefined) {
      permissionUpdates['editor_user_ids'] = Array.from(new Set(updates.editor_user_ids));
    }
    if (isOwner && updates.allow_all_members_edit !== undefined) {
      permissionUpdates['allow_all_members_edit'] = Boolean(updates.allow_all_members_edit);
    }
    if (isOwner) {
      permissionUpdates['is_draft'] = effectiveIsDraft;
    }

    let { data, error } = await this.supabase
      .from('world_pages')
      .update({
        ...baseUpdates,
        ...permissionUpdates,
        infobox: updates.infobox ?? [],
      })
      .eq('id', pageId)
      .select('*')
      .single();

    if (error && error.message.includes('is_draft')) {
      const { is_draft: _omitted, ...restPerm } = permissionUpdates;
      const retry = await this.supabase
        .from('world_pages')
        .update({
          ...baseUpdates,
          ...restPerm,
          infobox: updates.infobox ?? [],
        })
        .eq('id', pageId)
        .select('*')
        .single();
      data = retry.data ? { ...retry.data, is_draft: effectiveIsDraft } : null;
      error = retry.error;
    }

    if (
      error &&
      (error.message.includes('editor_user_ids') ||
        error.message.includes('allow_all_members_edit'))
    ) {
      const retry = await this.supabase
        .from('world_pages')
        .update({ ...baseUpdates, infobox: updates.infobox ?? [] })
        .eq('id', pageId)
        .select('*')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            ...permissionUpdates,
          }
        : null;
      error = retry.error;
    }

    if (error && error.message.includes('infobox')) {
      const retry = await this.supabase
        .from('world_pages')
        .update(baseUpdates)
        .eq('id', pageId)
        .select('*')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            infobox: updates.infobox ?? [],
            ...permissionUpdates,
          }
        : null;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Failed to update page.';
      this.patchState({ isLoading: false, error: msg }, 'Update Page Failed');
      this.toast.error(msg);
      return false;
    }

    let nextSecrets = [...this.activePageSecrets()];
    if (isOwner && updates.secretContent !== undefined) {
      const cleanSecret = updates.secretContent.trim();
      const existingSecret = nextSecrets[0];

      if (!this.isRichTextEmpty(cleanSecret)) {
        if (existingSecret) {
          const { data: updatedSecret } = await this.supabase
            .from('world_page_secrets')
            .update({ content: cleanSecret, trusted_user_ids: trustedMemberIds })
            .eq('id', existingSecret.id)
            .select('*')
            .single();
          if (updatedSecret) {
            nextSecrets = [updatedSecret as PageSecretBlock, ...nextSecrets.slice(1)];
          }
        } else {
          const { data: insertedSecret } = await this.supabase
            .from('world_page_secrets')
            .insert({
              page_id: pageId,
              world_id: worldId,
              creator_id: userId,
              heading: 'Secret Notes',
              content: cleanSecret,
              trusted_user_ids: trustedMemberIds,
            })
            .select('*')
            .single();
          if (insertedSecret) {
            nextSecrets = [insertedSecret as PageSecretBlock];
          }
        }
      } else if (existingSecret) {
        await this.supabase.from('world_page_secrets').delete().eq('id', existingSecret.id);
        nextSecrets = nextSecrets.slice(1);
      }
    }

    const updated = this.mapRawPage(data as WorldPageRecord, true);

    this.patchState(
      (s) => {
        let nextSummaries = [...s.categorySummaries];
        const nextCategoryState = { ...s.categoryPagesState };

        if (oldCategory !== newCategory) {
          nextSummaries = nextSummaries
            .map((c) => (c.category === oldCategory ? { ...c, count: Math.max(0, c.count - 1) } : c))
            .filter((c) => c.count > 0);

          const hasNew = nextSummaries.some((c) => c.category === newCategory);
          nextSummaries = hasNew
            ? nextSummaries.map((c) =>
                c.category === newCategory ? { ...c, count: c.count + 1 } : c
              )
            : [...nextSummaries, { category: newCategory, count: 1 }];

          if (nextCategoryState[oldCategory]) {
            nextCategoryState[oldCategory] = {
              ...nextCategoryState[oldCategory],
              pages: nextCategoryState[oldCategory].pages.filter((p) => p.id !== pageId),
            };
          }
          if (nextCategoryState[newCategory]) {
            nextCategoryState[newCategory] = {
              ...nextCategoryState[newCategory],
              pages: [updated, ...nextCategoryState[newCategory].pages.filter((p) => p.id !== pageId)],
            };
          }
        } else if (nextCategoryState[newCategory]) {
          nextCategoryState[newCategory] = {
            ...nextCategoryState[newCategory],
            pages: nextCategoryState[newCategory].pages.map((p) =>
              p.id === pageId ? updated : p
            ),
          };
        }

        return {
          activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, [updated]),
          categorySummaries: nextSummaries,
          categoryPagesState: nextCategoryState,
          activePageSecrets: nextSecrets,
          isLoading: false,
        };
      },
      'Page Updated'
    );

    if (wasDraft && !updated.is_draft) {
      this.toast.info(`Published "${updated.title}" to the World Wiki!`);
    } else if (!wasDraft && updated.is_draft) {
      this.toast.info(`Moved "${updated.title}" to Drafts (visible only to you).`);
    } else if (updated.is_draft) {
      this.toast.info(`Saved draft "${updated.title}".`);
    } else {
      this.toast.info(`Saved changes to "${updated.title}".`);
    }
    return true;
  }

  /**
   * World Owner action: Quickly publishes a Draft page (`isDraft = false`) or moves a page to Drafts (`isDraft = true`).
   */
  async setPageDraftStatus(pageId: string, isDraft: boolean): Promise<boolean> {
    if (!this.isActiveWorldOwner()) return false;
    const target = this.activeWorldPages().find((p) => p.id === pageId);
    if (!target) return false;

    const encodedTags = this.encodePageTags(target.tags ?? [], isDraft);
    const nowIso = new Date().toISOString();

    const optimistic: WorldPageRecord = {
      ...target,
      is_draft: isDraft,
      updated_at: nowIso,
    };

    this.patchState(
      (s) => {
        const catKey = (target.category || 'Uncategorized').trim();
        const nextCategoryState = { ...s.categoryPagesState };
        if (nextCategoryState[catKey]) {
          nextCategoryState[catKey] = {
            ...nextCategoryState[catKey],
            pages: nextCategoryState[catKey].pages.map((p) =>
              p.id === pageId ? optimistic : p
            ),
          };
        }
        return {
          activeWorldPages: this.mergePagesIntoCache(s.activeWorldPages, [optimistic]),
          categoryPagesState: nextCategoryState,
        };
      },
      isDraft ? `Move Page to Drafts (${target.title})` : `Publish Draft Page (${target.title})`
    );

    let { error } = await this.supabase
      .from('world_pages')
      .update({
        tags: encodedTags,
        is_draft: isDraft,
        updated_at: nowIso,
      })
      .eq('id', pageId);

    if (error && error.message.includes('is_draft')) {
      const retry = await this.supabase
        .from('world_pages')
        .update({
          tags: encodedTags,
          updated_at: nowIso,
        })
        .eq('id', pageId);
      error = retry.error;
    }

    if (error) {
      this.toast.error(error.message);
      return false;
    }

    this.toast.info(
      isDraft
        ? `Moved "${target.title}" to Drafts (visible only to you).`
        : `Published "${target.title}" to the World Wiki!`
    );
    return true;
  }

  /**
   * World Owner action: Updates a page's per-page edit permissions (`allow_all_members_edit` and `editor_user_ids`)
   * directly from the Page View or Composer.
   */
  async updatePagePermissions(
    pageId: string,
    permissions: {
      allow_all_members_edit: boolean;
      editor_user_ids: string[];
    }
  ): Promise<boolean> {
    if (!this.isActiveWorldOwner()) return false;
    const cleanEditorIds = Array.from(new Set(permissions.editor_user_ids ?? []));
    const allowAll = Boolean(permissions.allow_all_members_edit);

    this.patchState(
      (s) => ({
        activeWorldPages: s.activeWorldPages.map((p) =>
          p.id === pageId
            ? {
                ...p,
                allow_all_members_edit: allowAll,
                editor_user_ids: cleanEditorIds,
              }
            : p
        ),
      }),
      `Update Page Permissions (${pageId})`
    );

    const { error } = await this.supabase
      .from('world_pages')
      .update({
        allow_all_members_edit: allowAll,
        editor_user_ids: cleanEditorIds,
      })
      .eq('id', pageId);

    if (error) {
      this.toast.error(
        error.message.includes('editor_user_ids') ||
          error.message.includes('allow_all_members_edit')
          ? 'Could not save page permissions yet. Please re-run the latest SQL migration in Supabase.'
          : error.message
      );
      return false;
    }

    this.toast.info('Page edit permissions updated.');
    return true;
  }

  /**
   * World Owner action: Deletes a page (and its secret notes) from the active World.
   */
  async deletePage(pageId: string): Promise<boolean> {
    if (!this.isActiveWorldOwner()) return false;
    const target = this.activeWorldPages().find((p) => p.id === pageId);
    if (!target) return false;

    this.patchState({ isLoading: true, error: null }, `Delete Page (${target.title})`);

    await this.supabase.from('world_page_secrets').delete().eq('page_id', pageId);
    const { error } = await this.supabase.from('world_pages').delete().eq('id', pageId);
    if (error) {
      this.patchState({ isLoading: false, error: error.message }, 'Delete Page Failed');
      this.toast.error(error.message);
      return false;
    }

    const catKey = (target.category || 'Uncategorized').trim();

    this.patchState(
      (s) => {
        const nextSummaries = s.categorySummaries
          .map((c) => (c.category === catKey ? { ...c, count: Math.max(0, c.count - 1) } : c))
          .filter((c) => c.count > 0);

        const nextCategoryState = { ...s.categoryPagesState };
        if (nextCategoryState[catKey]) {
          nextCategoryState[catKey] = {
            ...nextCategoryState[catKey],
            pages: nextCategoryState[catKey].pages.filter((p) => p.id !== pageId),
          };
        }

        return {
          activeWorldPages: s.activeWorldPages.filter((p) => p.id !== pageId),
          sidebarSearchResults: s.sidebarSearchResults
            ? s.sidebarSearchResults.filter((p) => p.id !== pageId)
            : null,
          categorySummaries: nextSummaries,
          categoryPagesState: nextCategoryState,
          activePageId: s.activePageId === pageId ? null : s.activePageId,
          activePageSecrets: s.activePageId === pageId ? [] : s.activePageSecrets,
          isLoading: false,
        };
      },
      `Page Deleted (${target.title})`
    );

    this.toast.info(`Deleted page "${target.title}".`);
    return true;
  }

  /**
   * World Owner action: Permanently deletes a World and all of its Pages, Secret Notes, and Invitations.
   */
  async deleteWorld(worldId: string): Promise<boolean> {
    const active = this.activeWorld();
    const userId = this.auth.user()?.id;
    if (!active || active.id !== worldId || !userId || !this.isActiveWorldOwner()) {
      return false;
    }

    const worldName = active.name;
    this.patchState({ isLoading: true, error: null }, `Delete World (${worldName})`);

    // Delete child secrets and pages explicitly as well as relying on ON DELETE CASCADE
    await this.supabase.from('world_page_secrets').delete().eq('world_id', worldId);
    await this.supabase.from('world_pages').delete().eq('world_id', worldId);

    const { error } = await this.supabase
      .from('worlds')
      .delete()
      .eq('id', worldId)
      .eq('owner_id', userId);

    if (error) {
      this.patchState({ isLoading: false, error: error.message }, 'Delete World Failed');
      this.toast.error(error.message);
      return false;
    }

    this.patchState(
      (s) => ({
        myWorlds: s.myWorlds.filter((w) => w.id !== worldId),
        followedWorlds: s.followedWorlds.filter((w) => w.id !== worldId),
        communityWorlds: s.communityWorlds.filter((w) => w.id !== worldId),
        activeWorld: null,
        activeWorldPages: [],
        categorySummaries: [],
        categoryPagesState: {},
        sidebarSearchResults: null,
        activeWorldMembers: [],
        activeWorldPendingInvites: [],
        activePageId: null,
        activePageSecrets: [],
        isLoading: false,
        error: null,
      }),
      `World Deleted (${worldName})`
    );

    this.toast.info(`World "${worldName}" and all of its pages have been permanently deleted.`);
    return true;
  }

  isRichTextEmpty(html?: string): boolean {
    if (!html) return true;
    if (/<img\b/i.test(html)) return false;
    const stripped = html.replace(/<[^>]*>/g, '').trim();
    return stripped.length === 0;
  }

  async uploadMediaFile(file: File): Promise<string | null> {
    const userId = this.auth.user()?.id;
    if (!userId) return null;

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${userId}/${Date.now()}-${safeName}`;

    const { error } = await this.supabase.storage.from('world-media').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    });

    if (error) {
      this.toast.error(
        error.message.includes('Bucket not found')
          ? 'Storage bucket "world-media" not found. Run 003_world_media_storage.sql in Supabase SQL Editor, or paste an image URL.'
          : `Upload failed: ${error.message}`
      );
      return null;
    }

    const { data } = this.supabase.storage.from('world-media').getPublicUrl(path);
    this.toast.info('Image uploaded.');
    return data.publicUrl;
  }
}
