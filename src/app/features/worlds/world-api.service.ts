import { inject, Injectable } from '@angular/core';
import { PostgrestError } from '@supabase/supabase-js';
import { UserProfile } from '../../core/auth/auth.store';
import {
  AcceptWorldInviteRpcRow,
  CategoryCountRpcRow,
  DirectWorldInviteRpcRow,
  InvitePreviewRpcRow,
  ProfileRow,
  RespondToWorldInviteRpcRow,
  WorldDirectoryViewRow,
  WorldMemberInviteRow,
  WorldPageRow,
  WorldPageSecretRow,
  WorldPageSummaryRow,
} from '../../core/supabase/database.types';
import { SupabaseService } from '../../core/supabase/supabase.service';
import {
  CategorySummary,
  DirectWorldInvite,
  DRAFT_TAG_MARKER,
  InfoboxSection,
  isUuid,
  OutgoingWorldInvite,
  PageSecretBlock,
  RecentFollowerEvent,
  slugify,
  WorldInvitePreview,
  WorldPageRecord,
  WorldRecord,
} from './world.store';

export const LIGHTWEIGHT_PAGE_COLUMNS =
  'id, world_id, creator_id, title, slug, subtitle, category, tags, is_private, is_draft, trusted_user_ids, editor_user_ids, allow_all_members_edit, created_at, updated_at';

export const SAFE_WORLD_COLUMNS =
  'id, owner_id, name, slug, tagline, system, overview, is_public, allow_member_page_creation, member_ids, trusted_member_ids, created_at, updated_at';

const SAFE_WORLD_WITH_OWNER_SELECT = `${SAFE_WORLD_COLUMNS}, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)`;

@Injectable({
  providedIn: 'root',
})
export class WorldApiService {
  private readonly supabase = inject(SupabaseService).client;

  /**
   * Tracks whether the SQL views from `20261109_views_rls_and_atomic_rpcs.sql` are installed.
   * Queries use `worlds_directory_view` and `world_pages_summary_view` by default and
   * transparently fall back to explicit safe column projections if the migration hasn't been run yet.
   */
  private worldsViewAvailable = true;
  private pagesViewAvailable = true;

  private isMissingRelationError(error: PostgrestError | null): boolean {
    if (!error) return false;
    return (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.message.includes('worlds_directory_view') ||
      error.message.includes('world_pages_summary_view')
    );
  }

  private isMissingFunctionError(error: PostgrestError | null, fnName: string): boolean {
    if (!error) return false;
    return (
      error.code === '42883' ||
      error.code === 'PGRST202' ||
      error.message.includes(fnName)
    );
  }

  private normalizeWorldRow(row: WorldDirectoryViewRow): WorldRecord {
    const rawOwner = row.owner;
    const owner = Array.isArray(rawOwner) ? rawOwner[0] : rawOwner;
    return {
      ...row,
      invite_token: row.invite_token ?? undefined,
      owner: owner
        ? {
            username: owner.username,
            display_name: owner.display_name,
            avatar_url: owner.avatar_url,
          }
        : undefined,
    };
  }

  private unwrapJoinedProfile(
    joined: ProfileRow | ProfileRow[] | null | undefined
  ): UserProfile | null {
    if (!joined) return null;
    return Array.isArray(joined) ? (joined[0] ?? null) : joined;
  }

  // ============================================================================
  // VIEW-BACKED READ HELPERS (WITH SAFE COLUMN FALLBACK)
  // ============================================================================
  private async selectWorldsFromViewOrTable(
    buildQuery: (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      query: any
    ) => PromiseLike<{ data: WorldDirectoryViewRow[] | null; error: PostgrestError | null }>
  ): Promise<{ data: WorldRecord[]; error: PostgrestError | null }> {
    if (this.worldsViewAvailable) {
      const viewRes = await buildQuery(
        this.supabase.from('worlds_directory_view').select('*')
      );
      if (!viewRes.error) {
        return {
          data: (viewRes.data ?? []).map((r) => this.normalizeWorldRow(r)),
          error: null,
        };
      }
      if (this.isMissingRelationError(viewRes.error)) {
        this.worldsViewAvailable = false;
      } else {
        return { data: [], error: viewRes.error };
      }
    }

    const tableRes = await buildQuery(
      this.supabase.from('worlds').select(SAFE_WORLD_WITH_OWNER_SELECT)
    );
    return {
      data: (tableRes.data ?? []).map((r) => this.normalizeWorldRow(r)),
      error: tableRes.error,
    };
  }

  private async selectSingleWorldFromViewOrTable(
    buildQuery: (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      query: any
    ) => PromiseLike<{ data: WorldDirectoryViewRow | null; error: PostgrestError | null }>
  ): Promise<{ data: WorldRecord | null; error: PostgrestError | null }> {
    if (this.worldsViewAvailable) {
      const viewRes = await buildQuery(
        this.supabase.from('worlds_directory_view').select('*')
      );
      if (!viewRes.error) {
        return {
          data: viewRes.data ? this.normalizeWorldRow(viewRes.data) : null,
          error: null,
        };
      }
      if (this.isMissingRelationError(viewRes.error)) {
        this.worldsViewAvailable = false;
      } else {
        return { data: null, error: viewRes.error };
      }
    }

    const tableRes = await buildQuery(
      this.supabase.from('worlds').select(SAFE_WORLD_WITH_OWNER_SELECT)
    );
    return {
      data: tableRes.data ? this.normalizeWorldRow(tableRes.data) : null,
      error: tableRes.error,
    };
  }

  private async selectPageSummariesFromViewOrTable(
    buildQuery: (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      query: any
    ) => PromiseLike<{ data: WorldPageSummaryRow[] | null; error: PostgrestError | null }>
  ): Promise<Partial<WorldPageRecord>[]> {
    if (this.pagesViewAvailable) {
      const viewRes = await buildQuery(
        this.supabase.from('world_pages_summary_view').select('*')
      );
      if (!viewRes.error) {
        return viewRes.data ?? [];
      }
      if (this.isMissingRelationError(viewRes.error)) {
        this.pagesViewAvailable = false;
      } else {
        return [];
      }
    }

    const tableRes = await buildQuery(
      this.supabase.from('world_pages').select(LIGHTWEIGHT_PAGE_COLUMNS)
    );
    return tableRes.data ?? [];
  }

  // ============================================================================
  // DASHBOARD, FOLLOWS & PROFILE LISTS
  // ============================================================================
  async fetchDashboardWorldsAndFollows(
    userId: string,
    limit = 100
  ): Promise<{
    worlds: WorldRecord[];
    followingIds: string[] | null;
    error: PostgrestError | null;
  }> {
    const [worldsRes, followsRes] = await Promise.all([
      this.selectWorldsFromViewOrTable((q) =>
        q.order('updated_at', { ascending: false }).limit(limit)
      ),
      this.supabase
        .from('user_follows')
        .select('following_id')
        .eq('follower_id', userId)
        .returns<{ following_id: string }[]>(),
    ]);

    const followingIds = !followsRes.error
      ? (followsRes.data ?? []).map((r) => r.following_id)
      : null;

    return {
      worlds: worldsRes.data,
      followingIds,
      error: worldsRes.error,
    };
  }

  async fetchRecentLightweightPagesForWorlds(
    worldIds: string[],
    limit = 20
  ): Promise<Partial<WorldPageRecord>[]> {
    if (worldIds.length === 0) return [];
    return this.selectPageSummariesFromViewOrTable((q) =>
      q.in('world_id', worldIds).order('updated_at', { ascending: false }).limit(limit)
    );
  }

  async fetchRecentFollowerEvents(userId: string, limit = 15): Promise<RecentFollowerEvent[]> {
    const { data, error } = await this.supabase
      .from('user_follows')
      .select('created_at, follower:profiles!user_follows_follower_id_fkey(*)')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit)
      .returns<{ created_at: string; follower: ProfileRow | ProfileRow[] | null }[]>();

    if (error || !data) return [];

    return data
      .map((row): RecentFollowerEvent | null => {
        const prof = this.unwrapJoinedProfile(row.follower);
        if (!prof) return null;
        return {
          follower: prof,
          created_at: row.created_at,
        };
      })
      .filter((item): item is RecentFollowerEvent => item !== null);
  }

  async fetchFollowingIds(userId: string): Promise<string[] | null> {
    const res = await this.supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', userId)
      .returns<{ following_id: string }[]>();
    if (res.error || !res.data) return null;
    return res.data.map((r) => r.following_id);
  }

  async followUser(
    followerId: string,
    followingId: string
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase.from('user_follows').insert({
      follower_id: followerId,
      following_id: followingId,
    });
    return { error };
  }

  async unfollowUser(
    followerId: string,
    followingId: string
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('user_follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', followingId);
    return { error };
  }

  async fetchProfileFollowLists(profileId: string): Promise<{
    followers: UserProfile[];
    following: UserProfile[];
  }> {
    const [followersRes, followingRes] = await Promise.all([
      this.supabase
        .from('user_follows')
        .select('follower:profiles!user_follows_follower_id_fkey(*)')
        .eq('following_id', profileId)
        .order('created_at', { ascending: false })
        .returns<{ follower: ProfileRow | ProfileRow[] | null }[]>(),
      this.supabase
        .from('user_follows')
        .select('following:profiles!user_follows_following_id_fkey(*)')
        .eq('follower_id', profileId)
        .order('created_at', { ascending: false })
        .returns<{ following: ProfileRow | ProfileRow[] | null }[]>(),
    ]);

    const followers = !followersRes.error
      ? (followersRes.data ?? [])
          .map((r) => this.unwrapJoinedProfile(r.follower))
          .filter((p): p is UserProfile => Boolean(p))
      : [];

    const following = !followingRes.error
      ? (followingRes.data ?? [])
          .map((r) => this.unwrapJoinedProfile(r.following))
          .filter((p): p is UserProfile => Boolean(p))
      : [];

    return { followers, following };
  }

  async fetchProfileWorldsAndLightweightPages(
    ownerId: string,
    pageLimit = 50
  ): Promise<{
    worlds: WorldRecord[];
    rawPages: Partial<WorldPageRecord>[];
  }> {
    const worldsRes = await this.selectWorldsFromViewOrTable((q) =>
      q.eq('owner_id', ownerId).order('updated_at', { ascending: false })
    );

    const worlds = worldsRes.data;
    if (worlds.length === 0) {
      return { worlds: [], rawPages: [] };
    }

    const worldIds = worlds.map((w) => w.id);
    const rawPages = await this.selectPageSummariesFromViewOrTable((q) =>
      q.in('world_id', worldIds).order('updated_at', { ascending: false }).limit(pageLimit)
    );

    return { worlds, rawPages };
  }

  async fetchProfilesByIds(userIds: string[]): Promise<UserProfile[]> {
    if (userIds.length === 0) return [];
    const res = await this.supabase
      .from('profiles')
      .select('*')
      .in('id', userIds)
      .returns<ProfileRow[]>();
    return res.data ?? [];
  }

  // ============================================================================
  // INVITE LINKS & DIRECT WORLD INVITATIONS
  // ============================================================================
  async fetchInvitePreviewRpc(token: string): Promise<WorldInvitePreview | null> {
    const rpcRes = await this.supabase.rpc('get_world_invite_preview', { p_token: token });
    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const row = rpcRes.data[0] as InvitePreviewRpcRow;
      return {
        token,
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
    return null;
  }

  async acceptWorldInviteRpc(token: string): Promise<{
    data: AcceptWorldInviteRpcRow | null;
    error: PostgrestError | null;
  }> {
    const rpcRes = await this.supabase.rpc('accept_world_invite', { p_token: token });
    if (rpcRes.error || !Array.isArray(rpcRes.data) || rpcRes.data.length === 0) {
      return { data: null, error: rpcRes.error };
    }
    return {
      data: rpcRes.data[0] as AcceptWorldInviteRpcRow,
      error: null,
    };
  }

  async fetchIncomingDirectInvitesRpc(): Promise<DirectWorldInvite[] | null> {
    const rpcRes = await this.supabase.rpc('get_my_world_invites');
    if (rpcRes.error || !Array.isArray(rpcRes.data)) {
      return null;
    }

    return (rpcRes.data as DirectWorldInviteRpcRow[]).map((row) => ({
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
  }

  async respondToDirectWorldInviteRpc(
    inviteId: string,
    accept: boolean
  ): Promise<{
    joined: RespondToWorldInviteRpcRow | null;
    error: PostgrestError | null;
  }> {
    const rpcRes = await this.supabase.rpc('respond_to_world_invite', {
      p_invite_id: inviteId,
      p_accept: accept,
    });

    if (rpcRes.error) {
      return { joined: null, error: rpcRes.error };
    }

    const joined =
      Array.isArray(rpcRes.data) && rpcRes.data.length > 0
        ? (rpcRes.data[0] as RespondToWorldInviteRpcRow)
        : null;

    return { joined, error: null };
  }

  async fetchOrCreateWorldInviteToken(worldId: string): Promise<string | null> {
    const rpcRes = await this.supabase.rpc('get_or_create_world_invite_token', {
      p_world_id: worldId,
    });
    if (!rpcRes.error && typeof rpcRes.data === 'string' && rpcRes.data.trim()) {
      return rpcRes.data.trim();
    }

    const { token } = await this.regenerateWorldInviteToken(worldId);
    return token;
  }

  async regenerateWorldInviteToken(worldId: string): Promise<{
    token: string | null;
    error: PostgrestError | null;
  }> {
    const rpcRes = await this.supabase.rpc('regenerate_world_invite_token', {
      p_world_id: worldId,
    });

    if (!rpcRes.error && typeof rpcRes.data === 'string' && rpcRes.data.trim()) {
      return { token: rpcRes.data.trim(), error: null };
    }

    return { token: null, error: rpcRes.error };
  }

  async fetchOutgoingWorldInvites(worldId: string): Promise<OutgoingWorldInvite[] | null> {
    const res = await this.supabase
      .from('world_member_invites')
      .select(
        'id, world_id, invited_user_id, role, created_at, invited_user:profiles!world_member_invites_invited_user_id_fkey(*)'
      )
      .eq('world_id', worldId)
      .order('created_at', { ascending: false })
      .returns<
        (WorldMemberInviteRow & {
          invited_user: ProfileRow | ProfileRow[] | null;
        })[]
      >();

    if (res.error || !res.data) {
      return null;
    }

    return res.data
      .map((inv): OutgoingWorldInvite | null => {
        const invitedUser = this.unwrapJoinedProfile(inv.invited_user);
        if (!invitedUser) return null;
        return {
          id: inv.id,
          world_id: inv.world_id,
          invited_user_id: inv.invited_user_id,
          role: inv.role === 'trusted' ? 'trusted' : 'member',
          created_at: inv.created_at,
          invited_user: invitedUser,
        };
      })
      .filter((inv): inv is OutgoingWorldInvite => inv !== null);
  }

  async upsertWorldMemberInvite(payload: {
    world_id: string;
    invited_user_id: string;
    invited_by: string;
    role: 'member' | 'trusted';
  }): Promise<{
    data: WorldMemberInviteRow | null;
    error: PostgrestError | null;
  }> {
    const { data, error } = await this.supabase
      .from('world_member_invites')
      .upsert(payload, { onConflict: 'world_id,invited_user_id' })
      .select('id, world_id, invited_user_id, role, created_at')
      .single<WorldMemberInviteRow>();

    return {
      data: data ?? null,
      error,
    };
  }

  async updateWorldMemberInviteRole(
    inviteId: string,
    role: 'member' | 'trusted'
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('world_member_invites')
      .update({ role })
      .eq('id', inviteId);
    return { error };
  }

  async deleteWorldMemberInvite(inviteId: string): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('world_member_invites')
      .delete()
      .eq('id', inviteId);
    return { error };
  }

  async leaveWorldRpc(worldId: string): Promise<{ error: PostgrestError | null }> {
    const rpcRes = await this.supabase.rpc('leave_world', { p_world_id: worldId });
    return { error: rpcRes.error };
  }

  // ============================================================================
  // WORLDS CRUD, ROUTE RESOLUTION & ATOMIC MEMBER CLEARANCE
  // ============================================================================
  async createWorld(payload: {
    owner_id: string;
    name: string;
    tagline: string;
    system: string;
    overview: string;
    is_public: boolean;
  }): Promise<{ data: WorldRecord | null; error: PostgrestError | null }> {
    const { data, error } = await this.supabase
      .from('worlds')
      .insert(payload)
      .select(SAFE_WORLD_WITH_OWNER_SELECT)
      .single<WorldDirectoryViewRow>();
    return { data: data ? this.normalizeWorldRow(data) : null, error };
  }

  async fetchWorldById(worldId: string): Promise<{
    data: WorldRecord | null;
    error: PostgrestError | null;
  }> {
    return this.selectSingleWorldFromViewOrTable((q) => q.eq('id', worldId).maybeSingle());
  }

  /**
   * Resolves a World from a URL route (`/worlds/:username/:worldSlug` or `/worlds/:worldParam`)
   * using targeted owner/slug queries and redirect history instead of downloading all worlds.
   */
  async resolveWorldByRoute(
    worldParam: string,
    ownerParam?: string | null,
    currentUserId?: string | null
  ): Promise<{ data: WorldRecord | null; error: string | null }> {
    const cleanParam = (worldParam ?? '').trim();
    const norm = cleanParam.toLowerCase();
    const cleanOwner = (ownerParam ?? '').trim().toLowerCase().replace(/^@/, '');

    if (!norm) {
      return { data: null, error: 'World not found or access denied.' };
    }

    // 1. Direct UUID lookup
    if (isUuid(cleanParam)) {
      const worldRes = await this.fetchWorldById(cleanParam);
      return {
        data: worldRes.data,
        error: worldRes.error ? worldRes.error.message : null,
      };
    }

    // Helper to match a world from an owner's worlds list by slug or disambiguated short-ID suffix
    const matchFromList = (worlds: WorldRecord[], slugTarget: string): WorldRecord | null => {
      return (
        worlds.find(
          (w) => `${slugify(w.name)}-${w.id.slice(0, 6).toLowerCase()}` === slugTarget
        ) ??
        worlds.find((w) => (w.slug || slugify(w.name)) === slugTarget) ??
        null
      );
    };

    // 2. Scoped lookup: `/worlds/:username/:worldSlug`
    if (cleanOwner) {
      const ownerRes = await this.supabase
        .from('profiles')
        .select('id')
        .ilike('username', cleanOwner)
        .maybeSingle<{ id: string }>();

      if (ownerRes.data?.id) {
        const ownerWorldsRes = await this.selectWorldsFromViewOrTable((q) =>
          q.eq('owner_id', ownerRes.data!.id).order('created_at', { ascending: true })
        );
        if (ownerWorldsRes.error) {
          return { data: null, error: ownerWorldsRes.error.message };
        }
        const matched = matchFromList(ownerWorldsRes.data, norm);
        if (matched) {
          return { data: matched, error: null };
        }
      }

      // 2B. Check exact `(old_username, old_world_slug)` redirect
      const exactWorldId = await this.findWorldIdByExactRedirect(cleanOwner, norm);
      if (exactWorldId) {
        const redirected = await this.fetchWorldById(exactWorldId);
        if (redirected.data) {
          return { data: redirected.data, error: null };
        }
      }

      // 2C. Chained handle rename + world rename fallback
      const oldOwnerWorldIds = await this.findWorldIdsByOldUsernameRedirect(cleanOwner);
      if (oldOwnerWorldIds.length > 0) {
        const firstRedirectWorld = await this.fetchWorldById(oldOwnerWorldIds[0]);
        const newOwnerId = firstRedirectWorld.data?.owner_id;
        if (newOwnerId) {
          const newOwnerWorldsRes = await this.selectWorldsFromViewOrTable((q) =>
            q.eq('owner_id', newOwnerId).order('created_at', { ascending: true })
          );
          const matched = matchFromList(newOwnerWorldsRes.data, norm);
          if (matched) {
            return { data: matched, error: null };
          }
        }
      }
    }

    // 3. Bare `/worlds/:worldSlug` or short-ID suffix lookup
    const suffixMatch = norm.match(/^(.*)-([0-9a-f]{6,8})$/);
    const baseSlug = suffixMatch ? suffixMatch[1] : norm;

    const slugCandidatesRes = await this.selectWorldsFromViewOrTable((q) =>
      q.eq('slug', baseSlug).order('created_at', { ascending: true }).limit(20)
    );

    if (slugCandidatesRes.data.length > 0) {
      if (suffixMatch) {
        const shortId = suffixMatch[2];
        const byShortId = slugCandidatesRes.data.find((w) =>
          w.id.toLowerCase().startsWith(shortId)
        );
        if (byShortId) {
          return { data: byShortId, error: null };
        }
      }

      const preferred =
        slugCandidatesRes.data.find((w) => w.owner_id === currentUserId) ??
        slugCandidatesRes.data[0] ??
        null;
      if (preferred) {
        return { data: preferred, error: null };
      }
    }

    // 4. Bare slug redirect fallback
    if (!cleanOwner) {
      const bareWorldId = await this.findWorldIdByBareSlugRedirect(norm);
      if (bareWorldId) {
        const redirected = await this.fetchWorldById(bareWorldId);
        if (redirected.data) {
          return { data: redirected.data, error: null };
        }
      }
    }

    return { data: null, error: 'World not found or access denied.' };
  }

  async findWorldIdByExactRedirect(
    oldUsername: string,
    oldWorldSlug: string
  ): Promise<string | null> {
    const res = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_username', oldUsername)
      .ilike('old_world_slug', oldWorldSlug)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<{ world_id: string }>();
    return !res.error ? (res.data?.world_id ?? null) : null;
  }

  async findWorldIdsByOldUsernameRedirect(oldUsername: string): Promise<string[]> {
    const res = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_username', oldUsername)
      .order('created_at', { ascending: false })
      .returns<{ world_id: string }[]>();
    if (res.error || !res.data) return [];
    return res.data.map((r) => r.world_id);
  }

  async findWorldIdByBareSlugRedirect(oldWorldSlug: string): Promise<string | null> {
    const res = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_world_slug', oldWorldSlug)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<{ world_id: string }>();
    return !res.error ? (res.data?.world_id ?? null) : null;
  }

  async updateWorldMemberIds(worldId: string, memberIds: string[]): Promise<void> {
    await this.supabase
      .from('worlds')
      .update({ member_ids: memberIds })
      .eq('id', worldId);
  }

  async updateWorldOverviewWithFallback(
    worldId: string,
    basePayload: {
      name: string;
      tagline: string;
      system: string;
      overview: string;
      is_public: boolean;
      updated_at: string;
    },
    allowMemberPageCreation?: boolean
  ): Promise<{ data: WorldRecord | null; error: PostgrestError | null }> {
    const payload =
      allowMemberPageCreation !== undefined
        ? { ...basePayload, allow_member_page_creation: allowMemberPageCreation }
        : basePayload;

    const { data, error } = await this.supabase
      .from('worlds')
      .update(payload)
      .eq('id', worldId)
      .select(SAFE_WORLD_WITH_OWNER_SELECT)
      .single<WorldDirectoryViewRow>();

    return { data: data ? this.normalizeWorldRow(data) : null, error };
  }

  /**
   * Atomically promotes or demotes a World Member (`member` <-> `trusted`) on the server
   * via `set_world_member_role`, falling back to concurrent batch updates if the RPC
   * migration hasn't been executed yet.
   */
  async setWorldMemberRole(
    worldId: string,
    memberId: string,
    role: 'member' | 'trusted',
    nextTrustedIds: string[]
  ): Promise<{ error: PostgrestError | null }> {
    const rpcRes = await this.supabase.rpc('set_world_member_role', {
      p_world_id: worldId,
      p_member_id: memberId,
      p_role: role,
    });

    if (!rpcRes.error) {
      return { error: null };
    }

    if (!this.isMissingFunctionError(rpcRes.error, 'set_world_member_role')) {
      return { error: rpcRes.error };
    }

    // Fallback if `20261109_views_rls_and_atomic_rpcs.sql` hasn't been run yet
    const { error } = await this.supabase
      .from('worlds')
      .update({ trusted_member_ids: nextTrustedIds })
      .eq('id', worldId);

    if (error) {
      return { error };
    }

    await this.syncMemberTrustedClearanceConcurrent(worldId, memberId, role === 'trusted');
    return { error: null };
  }

  /**
   * Atomically removes a World Member and scrubs their clearance across all pages & secrets
   * via `remove_world_member`, falling back to concurrent updates if the RPC isn't installed yet.
   */
  async removeWorldMemberAtomic(
    worldId: string,
    memberId: string,
    nextMemberIds: string[],
    nextTrustedIds: string[]
  ): Promise<{ error: PostgrestError | null }> {
    const rpcRes = await this.supabase.rpc('remove_world_member', {
      p_world_id: worldId,
      p_member_id: memberId,
    });

    if (!rpcRes.error) {
      return { error: null };
    }

    if (!this.isMissingFunctionError(rpcRes.error, 'remove_world_member')) {
      return { error: rpcRes.error };
    }

    const { error } = await this.supabase
      .from('worlds')
      .update({
        member_ids: nextMemberIds,
        trusted_member_ids: nextTrustedIds,
      })
      .eq('id', worldId);

    await this.syncMemberTrustedClearanceConcurrent(worldId, memberId, false, true);
    return { error };
  }

  private async syncMemberTrustedClearanceConcurrent(
    worldId: string,
    memberId: string,
    grantClearance: boolean,
    alsoRemovePageEditorAccess = false
  ): Promise<void> {
    const [pagesRes, secretsRes] = await Promise.all([
      this.supabase
        .from('world_pages')
        .select('id, trusted_user_ids, editor_user_ids')
        .eq('world_id', worldId)
        .returns<
          { id: string; trusted_user_ids?: string[]; editor_user_ids?: string[] }[]
        >(),
      this.supabase
        .from('world_page_secrets')
        .select('id, trusted_user_ids')
        .eq('world_id', worldId)
        .returns<{ id: string; trusted_user_ids?: string[] }[]>(),
    ]);

    const pageUpdates = (pagesRes.data ?? []).map((page) => {
      const currentTrusted = page.trusted_user_ids ?? [];
      const updatedTrustedIds = grantClearance
        ? Array.from(new Set([...currentTrusted, memberId]))
        : currentTrusted.filter((id) => id !== memberId);

      const payload: { trusted_user_ids: string[]; editor_user_ids?: string[] } = {
        trusted_user_ids: updatedTrustedIds,
      };
      if (alsoRemovePageEditorAccess && Array.isArray(page.editor_user_ids)) {
        payload.editor_user_ids = page.editor_user_ids.filter((id) => id !== memberId);
      }

      return this.supabase.from('world_pages').update(payload).eq('id', page.id);
    });

    const secretUpdates = (secretsRes.data ?? []).map((sec) => {
      const current = sec.trusted_user_ids ?? [];
      const updatedIds = grantClearance
        ? Array.from(new Set([...current, memberId]))
        : current.filter((id) => id !== memberId);
      return this.supabase
        .from('world_page_secrets')
        .update({ trusted_user_ids: updatedIds })
        .eq('id', sec.id);
    });

    await Promise.all([...pageUpdates, ...secretUpdates]);
  }

  async deleteWorldCascade(
    worldId: string,
    ownerId: string
  ): Promise<{ error: PostgrestError | null }> {
    // Foreign keys on `world_pages`, `world_page_secrets`, `world_member_invites`, and `world_invite_tokens`
    // all specify `ON DELETE CASCADE`, so deleting the parent `worlds` row cascades atomically.
    const { error } = await this.supabase
      .from('worlds')
      .delete()
      .eq('id', worldId)
      .eq('owner_id', ownerId);
    return { error };
  }

  // ============================================================================
  // PAGES, CATEGORIES, SEARCH & SECRET NOTES
  // ============================================================================
  async fetchCategorySummaries(worldId: string): Promise<CategorySummary[]> {
    const rpcRes = await this.supabase.rpc('get_world_category_counts', {
      p_world_id: worldId,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return (rpcRes.data as CategoryCountRpcRow[]).map((row) => ({
        category: (row.category || 'Uncategorized').trim(),
        count: Number(row.page_count) || 0,
      }));
    }

    const fallbackRes = await this.supabase
      .from('world_pages')
      .select('category')
      .eq('world_id', worldId)
      .returns<{ category?: string }[]>();

    const countMap = new Map<string, number>();
    for (const row of fallbackRes.data ?? []) {
      const cat = (row.category || 'Uncategorized').trim();
      countMap.set(cat, (countMap.get(cat) ?? 0) + 1);
    }

    return Array.from(countMap.entries()).map(([category, count]) => ({
      category,
      count,
    }));
  }

  async fetchWorldOverviewInitialData(
    worldId: string,
    isOwner: boolean
  ): Promise<{
    summaries: CategorySummary[];
    rawRecentPages: Partial<WorldPageRecord>[];
    rawDraftPages: Partial<WorldPageRecord>[];
  }> {
    const [summaries, rawRecentPages, rawDraftPages] = await Promise.all([
      this.fetchCategorySummaries(worldId),
      this.selectPageSummariesFromViewOrTable((q) =>
        q.eq('world_id', worldId).order('updated_at', { ascending: false }).limit(8)
      ),
      isOwner
        ? this.selectPageSummariesFromViewOrTable((q) =>
            q
              .eq('world_id', worldId)
              .or(`is_draft.eq.true,tags.cs.{${DRAFT_TAG_MARKER}}`)
              .order('updated_at', { ascending: false })
          )
        : Promise.resolve([]),
    ]);

    return {
      summaries,
      rawRecentPages,
      rawDraftPages,
    };
  }

  async fetchCategoryPagesRange(
    worldId: string,
    category: string,
    from: number,
    to: number
  ): Promise<Partial<WorldPageRecord>[]> {
    return this.selectPageSummariesFromViewOrTable((q) =>
      q
        .eq('world_id', worldId)
        .eq('category', category)
        .order('updated_at', { ascending: false })
        .range(from, to)
    );
  }

  async searchSidebarPages(
    worldId: string,
    cleanQuery: string,
    limit = 40
  ): Promise<Partial<WorldPageRecord>[]> {
    const safeQuery = cleanQuery.replace(/[%_,()]/g, '').trim();
    if (!safeQuery) return [];

    return this.selectPageSummariesFromViewOrTable((q) =>
      q
        .eq('world_id', worldId)
        .or(
          `title.ilike.%${safeQuery}%,category.ilike.%${safeQuery}%,subtitle.ilike.%${safeQuery}%`
        )
        .order('updated_at', { ascending: false })
        .limit(limit)
    );
  }

  async searchWikiLinkPages(
    worldId: string,
    cleanQuery: string,
    limit = 15
  ): Promise<Partial<WorldPageRecord>[]> {
    const safeQuery = cleanQuery.replace(/[%_,()]/g, '').trim();
    if (!safeQuery) return [];

    return this.selectPageSummariesFromViewOrTable((q) =>
      q
        .eq('world_id', worldId)
        .or(`title.ilike.%${safeQuery}%,category.ilike.%${safeQuery}%`)
        .order('updated_at', { ascending: false })
        .limit(limit)
    );
  }

  async fetchPageByRouteParam(
    worldId: string,
    normParam: string
  ): Promise<WorldPageRecord | null> {
    if (!normParam) return null;

    // 1. Direct UUID lookup
    if (isUuid(normParam)) {
      const byUuidRes = await this.supabase
        .from('world_pages')
        .select('*')
        .eq('world_id', worldId)
        .eq('id', normParam)
        .maybeSingle<WorldPageRow>();
      if (byUuidRes.data) {
        return byUuidRes.data;
      }
    }

    // 2. Indexed `slug` column lookup (`WHERE world_id = $1 AND slug = $2`)
    const suffixMatch = normParam.match(/^(.*)-([0-9a-f]{6,8})$/);
    const baseSlug = suffixMatch ? suffixMatch[1] : normParam;

    const bySlugRes = await this.supabase
      .from('world_pages')
      .select('*')
      .eq('world_id', worldId)
      .eq('slug', baseSlug)
      .order('created_at', { ascending: true })
      .limit(10)
      .returns<WorldPageRow[]>();

    if (!bySlugRes.error && bySlugRes.data?.length) {
      if (suffixMatch) {
        const shortId = suffixMatch[2];
        const byShortId = bySlugRes.data.find((p) =>
          p.id.toLowerCase().startsWith(shortId)
        );
        if (byShortId) return byShortId;
      }
      return bySlugRes.data[0];
    }

    // 3. Check `page_slug_redirects` table in case the page title was renamed
    const pageRedirectRes = await this.supabase
      .from('page_slug_redirects')
      .select('page_id')
      .eq('world_id', worldId)
      .ilike('old_page_slug', normParam)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<{ page_id: string }>();

    const redirectedPageId = !pageRedirectRes.error ? pageRedirectRes.data?.page_id : null;
    if (redirectedPageId) {
      const targetRes = await this.supabase
        .from('world_pages')
        .select('*')
        .eq('id', redirectedPageId)
        .maybeSingle<WorldPageRow>();
      if (targetRes.data) {
        return targetRes.data;
      }
    }

    return null;
  }

  async fetchPageBodyAndSecrets(
    pageId: string,
    needsBodyFetch: boolean
  ): Promise<{
    rawPage: WorldPageRecord | null;
    secrets: PageSecretBlock[];
  }> {
    const [pageBodyRes, secretsRes] = await Promise.all([
      needsBodyFetch
        ? this.supabase
            .from('world_pages')
            .select('*')
            .eq('id', pageId)
            .maybeSingle<WorldPageRow>()
        : Promise.resolve({ data: null, error: null }),
      this.supabase
        .from('world_page_secrets')
        .select('*')
        .eq('page_id', pageId)
        .order('created_at', { ascending: true })
        .returns<WorldPageSecretRow[]>(),
    ]);

    return {
      rawPage: pageBodyRes.data ?? null,
      secrets: secretsRes.data ?? [],
    };
  }

  async insertWorldPageWithFallbacks(
    basePayload: {
      world_id: string;
      creator_id: string;
      title: string;
      subtitle: string;
      category: string;
      tags: string[];
      content: string;
      is_private: boolean;
      trusted_user_ids: string[];
    },
    extra: {
      infobox: InfoboxSection[];
      editor_user_ids: string[];
      allow_all_members_edit: boolean;
      is_draft: boolean;
    }
  ): Promise<{ data: WorldPageRecord | null; error: PostgrestError | null }> {
    const fullPayload = {
      ...basePayload,
      infobox: extra.infobox,
      editor_user_ids: extra.editor_user_ids,
      allow_all_members_edit: extra.allow_all_members_edit,
      is_draft: extra.is_draft,
    };

    const { data, error } = await this.supabase
      .from('world_pages')
      .insert(fullPayload)
      .select('*')
      .single<WorldPageRow>();

    return { data: data ?? null, error };
  }

  async insertPageSecret(payload: {
    page_id: string;
    world_id: string;
    creator_id: string;
    heading: string;
    content: string;
    trusted_user_ids: string[];
  }): Promise<PageSecretBlock | null> {
    const { data } = await this.supabase
      .from('world_page_secrets')
      .insert(payload)
      .select('*')
      .single<WorldPageSecretRow>();
    return data ?? null;
  }

  async updateWorldPageWithFallbacks(
    pageId: string,
    baseUpdates: Record<string, unknown>,
    permissionUpdates: Record<string, unknown>,
    infobox: InfoboxSection[],
    _effectiveIsDraft: boolean
  ): Promise<{ data: WorldPageRecord | null; error: PostgrestError | null }> {
    const { data, error } = await this.supabase
      .from('world_pages')
      .update({
        ...baseUpdates,
        ...permissionUpdates,
        infobox,
      })
      .eq('id', pageId)
      .select('*')
      .single<WorldPageRow>();

    return { data: data ?? null, error };
  }

  async updatePageSecret(
    secretId: string,
    content: string,
    trustedUserIds: string[]
  ): Promise<PageSecretBlock | null> {
    const { data } = await this.supabase
      .from('world_page_secrets')
      .update({ content, trusted_user_ids: trustedUserIds })
      .eq('id', secretId)
      .select('*')
      .single<WorldPageSecretRow>();
    return data ?? null;
  }

  async deletePageSecretById(secretId: string): Promise<void> {
    await this.supabase.from('world_page_secrets').delete().eq('id', secretId);
  }

  async updatePageDraftStatusWithFallback(
    pageId: string,
    encodedTags: string[],
    isDraft: boolean,
    nowIso: string
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('world_pages')
      .update({
        tags: encodedTags,
        is_draft: isDraft,
        updated_at: nowIso,
      })
      .eq('id', pageId);

    return { error };
  }

  async updatePagePermissions(
    pageId: string,
    allowAllMembersEdit: boolean,
    editorUserIds: string[]
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('world_pages')
      .update({
        allow_all_members_edit: allowAllMembersEdit,
        editor_user_ids: editorUserIds,
      })
      .eq('id', pageId);
    return { error };
  }

  async deletePageCascade(pageId: string): Promise<{ error: PostgrestError | null }> {
    // `world_page_secrets.page_id` has `ON DELETE CASCADE`, so deleting `world_pages` cascades atomically.
    const { error } = await this.supabase.from('world_pages').delete().eq('id', pageId);
    return { error };
  }

  // ============================================================================
  // STORAGE MEDIA UPLOADS
  // ============================================================================
  async uploadWorldMediaFile(
    path: string,
    file: File
  ): Promise<{ publicUrl: string | null; errorMessage: string | null }> {
    const { error } = await this.supabase.storage.from('world-media').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    });

    if (error) {
      return { publicUrl: null, errorMessage: error.message };
    }

    const { data } = this.supabase.storage.from('world-media').getPublicUrl(path);
    return { publicUrl: data.publicUrl, errorMessage: null };
  }
}
