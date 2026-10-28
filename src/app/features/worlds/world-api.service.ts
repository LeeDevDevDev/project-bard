import { inject, Injectable } from '@angular/core';
import { PostgrestError } from '@supabase/supabase-js';
import { UserProfile } from '../../core/auth/auth.store';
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
  'id, world_id, creator_id, title, subtitle, category, tags, is_private, trusted_user_ids, editor_user_ids, allow_all_members_edit, created_at, updated_at';

const WORLD_WITH_OWNER_SELECT =
  '*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)';

@Injectable({
  providedIn: 'root',
})
export class WorldApiService {
  private readonly supabase = inject(SupabaseService).client;

  // ============================================================================
  // DASHBOARD, FOLLOWS & PROFILE LISTS
  // ============================================================================
  async fetchDashboardWorldsAndFollows(userId: string): Promise<{
    worlds: WorldRecord[];
    followingIds: string[] | null;
    error: PostgrestError | null;
  }> {
    const [worldsRes, followsRes] = await Promise.all([
      this.supabase
        .from('worlds')
        .select(WORLD_WITH_OWNER_SELECT)
        .order('updated_at', { ascending: false }),
      this.supabase
        .from('user_follows')
        .select('following_id')
        .eq('follower_id', userId),
    ]);

    const followingIds = !followsRes.error
      ? ((followsRes.data ?? []) as { following_id: string }[]).map((r) => r.following_id)
      : null;

    return {
      worlds: (worldsRes.data ?? []) as WorldRecord[],
      followingIds,
      error: worldsRes.error,
    };
  }

  async fetchRecentLightweightPagesForWorlds(
    worldIds: string[],
    limit = 20
  ): Promise<Partial<WorldPageRecord>[]> {
    if (worldIds.length === 0) return [];
    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .in('world_id', worldIds)
      .order('updated_at', { ascending: false })
      .limit(limit);
    return (res.data ?? []) as Partial<WorldPageRecord>[];
  }

  async fetchRecentFollowerEvents(userId: string, limit = 15): Promise<RecentFollowerEvent[]> {
    const followersRes = await this.supabase
      .from('user_follows')
      .select('follower_id, created_at')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (followersRes.error || !Array.isArray(followersRes.data) || followersRes.data.length === 0) {
      return [];
    }

    const rows = followersRes.data as { follower_id: string; created_at: string }[];
    const followerIds = Array.from(new Set(rows.map((r) => r.follower_id)));
    const profiles = await this.fetchProfilesByIds(followerIds);
    const profileMap = new Map<string, UserProfile>(profiles.map((p) => [p.id, p]));

    return rows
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

  async fetchFollowingIds(userId: string): Promise<string[] | null> {
    const res = await this.supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', userId);
    if (res.error || !res.data) return null;
    return (res.data as { following_id: string }[]).map((r) => r.following_id);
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

    const profiles = await this.fetchProfilesByIds(allProfileIds);
    const profileMap = new Map<string, UserProfile>(profiles.map((p) => [p.id, p]));

    const followers = followerIds
      .map((id) => profileMap.get(id))
      .filter((p): p is UserProfile => Boolean(p));
    const following = followingIds
      .map((id) => profileMap.get(id))
      .filter((p): p is UserProfile => Boolean(p));

    return { followers, following };
  }

  async fetchProfileWorldsAndLightweightPages(ownerId: string): Promise<{
    worlds: WorldRecord[];
    rawPages: Partial<WorldPageRecord>[];
  }> {
    const worldsRes = await this.supabase
      .from('worlds')
      .select(WORLD_WITH_OWNER_SELECT)
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false });

    const worlds = (worldsRes.data ?? []) as WorldRecord[];
    if (worlds.length === 0) {
      return { worlds: [], rawPages: [] };
    }

    const worldIds = worlds.map((w) => w.id);
    const pagesRes = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .in('world_id', worldIds)
      .order('updated_at', { ascending: false });

    return {
      worlds,
      rawPages: (pagesRes.data ?? []) as Partial<WorldPageRecord>[],
    };
  }

  async fetchProfilesByIds(userIds: string[]): Promise<UserProfile[]> {
    if (userIds.length === 0) return [];
    const res = await this.supabase.from('profiles').select('*').in('id', userIds);
    return (res.data ?? []) as UserProfile[];
  }

  // ============================================================================
  // INVITE LINKS & DIRECT WORLD INVITATIONS
  // ============================================================================
  async fetchInvitePreviewRpc(token: string): Promise<WorldInvitePreview | null> {
    const rpcRes = await this.supabase.rpc('get_world_invite_preview', { p_token: token });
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

  async fetchWorldByInviteTokenFallback(token: string): Promise<WorldRecord | null> {
    const res = await this.supabase
      .from('worlds')
      .select(WORLD_WITH_OWNER_SELECT)
      .eq('invite_token', token)
      .maybeSingle();

    if (res.error || !res.data) return null;
    return res.data as WorldRecord;
  }

  async acceptWorldInviteRpc(token: string): Promise<{
    data: {
      world_id: string;
      world_name: string;
      world_slug: string;
      owner_username: string;
    } | null;
    error: PostgrestError | null;
  }> {
    const rpcRes = await this.supabase.rpc('accept_world_invite', { p_token: token });
    if (rpcRes.error || !Array.isArray(rpcRes.data) || rpcRes.data.length === 0) {
      return { data: null, error: rpcRes.error };
    }
    return {
      data: rpcRes.data[0] as {
        world_id: string;
        world_name: string;
        world_slug: string;
        owner_username: string;
      },
      error: null,
    };
  }

  async fetchIncomingDirectInvitesRpc(): Promise<DirectWorldInvite[] | null> {
    const rpcRes = await this.supabase.rpc('get_my_world_invites');
    if (rpcRes.error || !Array.isArray(rpcRes.data)) {
      return null;
    }

    return (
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
  }

  async respondToDirectWorldInviteRpc(
    inviteId: string,
    accept: boolean
  ): Promise<{
    joined: {
      world_id: string;
      world_name: string;
      world_slug: string;
      owner_username: string;
      role: string;
    } | null;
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
        ? (rpcRes.data[0] as {
            world_id: string;
            world_name: string;
            world_slug: string;
            owner_username: string;
            role: string;
          })
        : null;

    return { joined, error: null };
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
      return { token: null, error: updateRes.error };
    }

    return {
      token: (updateRes.data as { invite_token: string }).invite_token,
      error: null,
    };
  }

  async fetchOutgoingWorldInvites(worldId: string): Promise<OutgoingWorldInvite[] | null> {
    const res = await this.supabase
      .from('world_member_invites')
      .select('id, world_id, invited_user_id, role, created_at')
      .eq('world_id', worldId)
      .order('created_at', { ascending: false });

    if (res.error || !res.data) {
      return null;
    }

    const rawInvites = res.data as {
      id: string;
      world_id: string;
      invited_user_id: string;
      role: string;
      created_at: string;
    }[];

    if (rawInvites.length === 0) {
      return [];
    }

    const userIds = Array.from(new Set(rawInvites.map((i) => i.invited_user_id)));
    const profiles = await this.fetchProfilesByIds(userIds);
    const profileMap = new Map<string, UserProfile>(profiles.map((p) => [p.id, p]));

    return rawInvites
      .map((inv) => ({
        id: inv.id,
        world_id: inv.world_id,
        invited_user_id: inv.invited_user_id,
        role: (inv.role === 'trusted' ? 'trusted' : 'member') as 'member' | 'trusted',
        created_at: inv.created_at,
        invited_user: profileMap.get(inv.invited_user_id),
      }))
      .filter((inv) => Boolean(inv.invited_user));
  }

  async upsertWorldMemberInvite(payload: {
    world_id: string;
    invited_user_id: string;
    invited_by: string;
    role: 'member' | 'trusted';
  }): Promise<{
    data: {
      id: string;
      world_id: string;
      invited_user_id: string;
      role: string;
      created_at: string;
    } | null;
    error: PostgrestError | null;
  }> {
    const { data, error } = await this.supabase
      .from('world_member_invites')
      .upsert(payload, { onConflict: 'world_id,invited_user_id' })
      .select('id, world_id, invited_user_id, role, created_at')
      .single();

    return {
      data: (data as {
        id: string;
        world_id: string;
        invited_user_id: string;
        role: string;
        created_at: string;
      } | null) ?? null,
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
  // WORLDS CRUD, RESOLUTION & MEMBER CLEARANCE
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
      .select(WORLD_WITH_OWNER_SELECT)
      .single();
    return { data: (data as WorldRecord | null) ?? null, error };
  }

  async fetchWorldById(worldId: string): Promise<{
    data: WorldRecord | null;
    error: PostgrestError | null;
  }> {
    const res = await this.supabase
      .from('worlds')
      .select(WORLD_WITH_OWNER_SELECT)
      .eq('id', worldId)
      .maybeSingle();
    return { data: (res.data as WorldRecord | null) ?? null, error: res.error };
  }

  async fetchAllVisibleWorldsOrderedByCreated(): Promise<{
    data: WorldRecord[];
    error: PostgrestError | null;
  }> {
    const res = await this.supabase
      .from('worlds')
      .select(WORLD_WITH_OWNER_SELECT)
      .order('created_at', { ascending: true });
    return { data: (res.data ?? []) as WorldRecord[], error: res.error };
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
      .maybeSingle();
    return !res.error ? (res.data?.world_id ?? null) : null;
  }

  async findWorldIdsByOldUsernameRedirect(oldUsername: string): Promise<string[]> {
    const res = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_username', oldUsername)
      .order('created_at', { ascending: false });
    if (res.error || !res.data) return [];
    return (res.data as { world_id: string }[]).map((r) => r.world_id);
  }

  async findWorldIdByBareSlugRedirect(oldWorldSlug: string): Promise<string | null> {
    const res = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_world_slug', oldWorldSlug)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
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
    const payloadWithMemberCreation =
      allowMemberPageCreation !== undefined
        ? { ...basePayload, allow_member_page_creation: allowMemberPageCreation }
        : basePayload;

    let { data, error } = await this.supabase
      .from('worlds')
      .update(payloadWithMemberCreation)
      .eq('id', worldId)
      .select(WORLD_WITH_OWNER_SELECT)
      .single();

    if (error && error.message.includes('allow_member_page_creation')) {
      const retry = await this.supabase
        .from('worlds')
        .update(basePayload)
        .eq('id', worldId)
        .select(WORLD_WITH_OWNER_SELECT)
        .single();
      data = retry.data
        ? {
            ...retry.data,
            allow_member_page_creation: Boolean(allowMemberPageCreation),
          }
        : null;
      error = retry.error;
    }

    return { data: (data as WorldRecord | null) ?? null, error };
  }

  async updateWorldTrustedMemberIds(
    worldId: string,
    trustedMemberIds: string[]
  ): Promise<{ error: PostgrestError | null }> {
    const { error } = await this.supabase
      .from('worlds')
      .update({ trusted_member_ids: trustedMemberIds })
      .eq('id', worldId);
    return { error };
  }

  async updateWorldMembersAndTrustedIdsWithFallback(
    worldId: string,
    memberIds: string[],
    trustedMemberIds: string[]
  ): Promise<void> {
    const updateRes = await this.supabase
      .from('worlds')
      .update({
        member_ids: memberIds,
        trusted_member_ids: trustedMemberIds,
      })
      .eq('id', worldId);

    if (updateRes.error && updateRes.error.message.includes('trusted_member_ids')) {
      await this.supabase
        .from('worlds')
        .update({ member_ids: memberIds })
        .eq('id', worldId);
    }
  }

  async syncMemberTrustedClearance(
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

  async deleteWorldCascade(
    worldId: string,
    ownerId: string
  ): Promise<{ error: PostgrestError | null }> {
    await this.supabase.from('world_page_secrets').delete().eq('world_id', worldId);
    await this.supabase.from('world_pages').delete().eq('world_id', worldId);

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

  async fetchWorldOverviewInitialData(
    worldId: string,
    isOwner: boolean
  ): Promise<{
    summaries: CategorySummary[];
    rawRecentPages: Partial<WorldPageRecord>[];
    rawDraftPages: Partial<WorldPageRecord>[];
  }> {
    const [summaries, recentPagesRes, draftsRes] = await Promise.all([
      this.fetchCategorySummaries(worldId),
      this.supabase
        .from('world_pages')
        .select(LIGHTWEIGHT_PAGE_COLUMNS)
        .eq('world_id', worldId)
        .order('updated_at', { ascending: false })
        .limit(8),
      isOwner
        ? this.supabase
            .from('world_pages')
            .select(LIGHTWEIGHT_PAGE_COLUMNS)
            .eq('world_id', worldId)
            .contains('tags', [DRAFT_TAG_MARKER])
            .order('updated_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    return {
      summaries,
      rawRecentPages: (recentPagesRes.data ?? []) as Partial<WorldPageRecord>[],
      rawDraftPages: (draftsRes.data ?? []) as Partial<WorldPageRecord>[],
    };
  }

  async fetchCategoryPagesRange(
    worldId: string,
    category: string,
    from: number,
    to: number
  ): Promise<Partial<WorldPageRecord>[]> {
    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', worldId)
      .eq('category', category)
      .order('updated_at', { ascending: false })
      .range(from, to);
    return (res.data ?? []) as Partial<WorldPageRecord>[];
  }

  async searchSidebarPages(
    worldId: string,
    cleanQuery: string,
    limit = 40
  ): Promise<Partial<WorldPageRecord>[]> {
    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', worldId)
      .or(`title.ilike.%${cleanQuery}%,category.ilike.%${cleanQuery}%,subtitle.ilike.%${cleanQuery}%`)
      .order('updated_at', { ascending: false })
      .limit(limit);
    return (res.data ?? []) as Partial<WorldPageRecord>[];
  }

  async searchWikiLinkPages(
    worldId: string,
    cleanQuery: string,
    limit = 15
  ): Promise<Partial<WorldPageRecord>[]> {
    const res = await this.supabase
      .from('world_pages')
      .select(LIGHTWEIGHT_PAGE_COLUMNS)
      .eq('world_id', worldId)
      .or(`title.ilike.%${cleanQuery}%,category.ilike.%${cleanQuery}%`)
      .order('updated_at', { ascending: false })
      .limit(limit);
    return (res.data ?? []) as Partial<WorldPageRecord>[];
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
        .maybeSingle();
      if (byUuidRes.data) {
        return byUuidRes.data as WorldPageRecord;
      }
    }

    // 2. Indexed `slug` column lookup (`WHERE world_id = $1 AND slug = $2`)
    const bySlugRes = await this.supabase
      .from('world_pages')
      .select('*')
      .eq('world_id', worldId)
      .eq('slug', normParam)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!bySlugRes.error && bySlugRes.data) {
      return bySlugRes.data as WorldPageRecord;
    }

    // 3. Fallback title ILIKE match (if `slug` column migration hasn't been run yet)
    const titleGuess = normParam.replace(/-/g, '%');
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
          slugify(p.title) === normParam ||
          `${slugify(p.title)}-${p.id.slice(0, 6).toLowerCase()}` === normParam
      );
      if (exactMatch) {
        return exactMatch;
      }
    }

    // 4. Check `page_slug_redirects` table in case the page title was renamed
    const pageRedirectRes = await this.supabase
      .from('page_slug_redirects')
      .select('page_id')
      .eq('world_id', worldId)
      .ilike('old_page_slug', normParam)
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
        return targetRes.data as WorldPageRecord;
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
        ? this.supabase.from('world_pages').select('*').eq('id', pageId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      this.supabase
        .from('world_page_secrets')
        .select('*')
        .eq('page_id', pageId)
        .order('created_at', { ascending: true }),
    ]);

    return {
      rawPage: (pageBodyRes.data as WorldPageRecord | null) ?? null,
      secrets: (secretsRes.data ?? []) as PageSecretBlock[],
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
          infobox: extra.infobox,
          editor_user_ids: extra.editor_user_ids,
          allow_all_members_edit: extra.allow_all_members_edit,
        })
        .select('*')
        .single();
      data = retry.data ? { ...retry.data, is_draft: extra.is_draft } : null;
      error = retry.error;
    }

    if (
      error &&
      (error.message.includes('editor_user_ids') ||
        error.message.includes('allow_all_members_edit'))
    ) {
      const retry = await this.supabase
        .from('world_pages')
        .insert({ ...basePayload, infobox: extra.infobox })
        .select('*')
        .single();
      data = retry.data
        ? {
            ...retry.data,
            editor_user_ids: extra.editor_user_ids,
            allow_all_members_edit: extra.allow_all_members_edit,
            is_draft: extra.is_draft,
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
            infobox: extra.infobox,
            editor_user_ids: extra.editor_user_ids,
            allow_all_members_edit: extra.allow_all_members_edit,
            is_draft: extra.is_draft,
          }
        : null;
      error = retry.error;
    }

    return { data: (data as WorldPageRecord | null) ?? null, error };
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
      .single();
    return (data as PageSecretBlock | null) ?? null;
  }

  async updateWorldPageWithFallbacks(
    pageId: string,
    baseUpdates: Record<string, unknown>,
    permissionUpdates: Record<string, unknown>,
    infobox: InfoboxSection[],
    effectiveIsDraft: boolean
  ): Promise<{ data: WorldPageRecord | null; error: PostgrestError | null }> {
    let { data, error } = await this.supabase
      .from('world_pages')
      .update({
        ...baseUpdates,
        ...permissionUpdates,
        infobox,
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
          infobox,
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
        .update({ ...baseUpdates, infobox })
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
            infobox,
            ...permissionUpdates,
          }
        : null;
      error = retry.error;
    }

    return { data: (data as WorldPageRecord | null) ?? null, error };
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
      .single();
    return (data as PageSecretBlock | null) ?? null;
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
    await this.supabase.from('world_page_secrets').delete().eq('page_id', pageId);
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
