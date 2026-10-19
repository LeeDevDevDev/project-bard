import { computed, inject, Injectable } from '@angular/core';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { SignalStore } from '../../core/state/signal-store';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { ToastStore } from '../../core/ui/toast.store';

export interface WorldRecord {
  id: string;
  owner_id: string;
  name: string;
  tagline: string;
  system: string;
  overview: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  owner?: Pick<UserProfile, 'username' | 'display_name' | 'avatar_url'>;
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
  subtitle: string;
  category: string;
  tags: string[];
  content: string;
  infobox?: InfoboxSection[];
  is_private: boolean;
  trusted_user_ids: string[];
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

export interface CategoryGroup {
  category: string;
  pages: WorldPageRecord[];
}

export interface WorldState {
  myWorlds: WorldRecord[];
  communityWorlds: WorldRecord[];
  activeWorld: WorldRecord | null;
  activeWorldPages: WorldPageRecord[];
  activePageId: string | null;
  activePageSecrets: PageSecretBlock[];
  hasLoadedDashboard: boolean;
  isLoading: boolean;
  isLoadingPage: boolean;
  error: string | null;
}

const INITIAL_WORLD_STATE: WorldState = {
  myWorlds: [],
  communityWorlds: [],
  activeWorld: null,
  activeWorldPages: [],
  activePageId: null,
  activePageSecrets: [],
  hasLoadedDashboard: false,
  isLoading: false,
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

@Injectable({
  providedIn: 'root',
})
export class WorldStore extends SignalStore<WorldState> {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastStore);

  readonly myWorlds = this.select((s) => s.myWorlds);
  readonly communityWorlds = this.select((s) => s.communityWorlds);
  readonly activeWorld = this.select((s) => s.activeWorld);
  readonly activeWorldPages = this.select((s) => s.activeWorldPages);
  readonly activePageId = this.select((s) => s.activePageId);
  readonly activePageSecrets = this.select((s) => s.activePageSecrets);
  readonly hasLoadedDashboard = this.select((s) => s.hasLoadedDashboard);
  readonly isLoading = this.select((s) => s.isLoading);
  readonly isLoadingPage = this.select((s) => s.isLoadingPage);
  readonly error = this.select((s) => s.error);

  readonly showDashboardSkeleton = computed(
    () => !this.hasLoadedDashboard() || (this.isLoading() && this.myWorlds().length === 0)
  );

  readonly isActiveWorldOwner = computed(() => {
    const userId = this.auth.user()?.id;
    const worldOwnerId = this.activeWorld()?.owner_id;
    return Boolean(userId && worldOwnerId && userId === worldOwnerId);
  });

  readonly activePage = computed<WorldPageRecord | null>(() => {
    const pageId = this.activePageId();
    if (!pageId) return null;
    return this.activeWorldPages().find((p) => p.id === pageId) ?? null;
  });

  readonly activePageSecretContent = computed<string>(() => {
    const secrets = this.activePageSecrets();
    if (secrets.length === 0) return '';
    return secrets.map((s) => s.content).join('\n');
  });

  readonly hasSecretClearance = computed<boolean>(() => {
    return this.isActiveWorldOwner() || this.activePageSecrets().length > 0;
  });

  /**
   * Dynamically groups all pages in the active World by their category!
   * Campaigns are sorted first if present, followed alphabetically by every category in use.
   */
  readonly pagesByCategory = computed<CategoryGroup[]>(() => {
    const pages = this.activeWorldPages();
    const map = new Map<string, WorldPageRecord[]>();

    for (const p of pages) {
      const cat = (p.category || 'Uncategorized').trim();
      const existing = map.get(cat) ?? [];
      existing.push(p);
      map.set(cat, existing);
    }

    return Array.from(map.entries())
      .map(([category, list]) => ({ category, pages: list }))
      .sort((a, b) => {
        if (a.category.toLowerCase() === 'campaign') return -1;
        if (b.category.toLowerCase() === 'campaign') return 1;
        return a.category.localeCompare(b.category);
      });
  });

  /**
   * Combines default suggestions with any custom categories the user has already created in this World.
   */
  readonly availableCategories = computed<string[]>(() => {
    const set = new Set<string>(DEFAULT_CATEGORY_SUGGESTIONS);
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

  async loadDashboardWorlds(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;

    this.patchState({ isLoading: true, error: null }, 'Load Dashboard Worlds');

    const { data, error } = await this.supabase
      .from('worlds')
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .order('updated_at', { ascending: false });

    if (error) {
      this.patchState(
        { hasLoadedDashboard: true, isLoading: false, error: error.message },
        'Load Worlds Failed'
      );
      return;
    }

    const allWorlds = (data ?? []) as WorldRecord[];
    this.patchState(
      {
        myWorlds: allWorlds.filter((w) => w.owner_id === userId),
        communityWorlds: allWorlds.filter((w) => w.owner_id !== userId && w.is_public),
        hasLoadedDashboard: true,
        isLoading: false,
        error: null,
      },
      'Dashboard Worlds Loaded'
    );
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
   * Because worlds are namespaced under `/worlds/:username/:worldSlug`, two different users
   * can both have "forgotten-realms" without any hash suffix!
   * Only if the SAME owner creates two worlds with the exact same name does the duplicate get a 6-char ID suffix.
   */
  worldSlug(world: WorldRecord): string {
    const base = slugify(world.name);
    const knownMap = new Map<string, WorldRecord>();
    for (const w of [...this.myWorlds(), ...this.communityWorlds()]) {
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
   * If two pages in the same World have the exact same title, the duplicate gets a 6-char ID suffix ("lord-cassian-04fe1e").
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

  /**
   * Canonical router commands for a World Overview: `['/worlds', username, worldSlug]`
   */
  worldRouteCommands(world: WorldRecord): string[] {
    return ['/worlds', this.worldOwnerUsername(world), this.worldSlug(world)];
  }

  /**
   * Canonical router commands for a Page inside a World: `['/worlds', username, worldSlug, 'pages', pageSlug]`
   */
  pageRouteCommands(world: WorldRecord, page: WorldPageRecord): string[] {
    return [
      '/worlds',
      this.worldOwnerUsername(world),
      this.worldSlug(world),
      'pages',
      this.pageSlug(page),
    ];
  }

  /**
   * Checks whether route parameters (`:ownerParam`, `:worldId`) match the currently loaded activeWorld.
   */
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
   * Resolves a page from a route parameter (supports clean slug, disambiguated slug-shortId, or full UUID fallback).
   */
  resolvePageFromParam(pageParam: string): WorldPageRecord | undefined {
    const norm = (pageParam ?? '').trim().toLowerCase();
    if (!norm) return undefined;
    const pages = this.activeWorldPages();

    // 1. Exact UUID match (fallback for old UUID links or #page:<uuid>)
    const byId = pages.find((p) => p.id.toLowerCase() === norm);
    if (byId) return byId;

    // 2. Exact computed pageSlug match (handles both clean slug and disambiguated slug-shortId)
    const byExactSlug = pages.find((p) => this.pageSlug(p).toLowerCase() === norm);
    if (byExactSlug) return byExactSlug;

    // 3. Base slug match
    const byBaseSlug = pages.find((p) => slugify(p.title) === norm);
    if (byBaseSlug) return byBaseSlug;

    // 4. Short-ID suffix fallback (e.g. if a disambiguated page was renamed)
    const suffixMatch = norm.match(/-([0-9a-f]{6,8})$/);
    if (suffixMatch) {
      const shortId = suffixMatch[1];
      return pages.find((p) => p.id.toLowerCase().startsWith(shortId));
    }

    return undefined;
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
      { isLoading: true, error: null, activePageId: null, activePageSecrets: [] },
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
          // If an active user `:username` currently has a world with this slug, it ALWAYS wins first!
          const ownerWorlds = allWorlds.filter(
            (w) => this.worldOwnerUsername(w) === cleanOwner
          );

          resolvedWorld =
            ownerWorlds.find(
              (w) => `${slugify(w.name)}-${w.id.slice(0, 6).toLowerCase()}` === norm
            ) ??
            ownerWorlds.find((w) => slugify(w.name) === norm) ??
            null;

          // STAGE 2: Query `world_slug_redirects` table (if DM renamed their `@username` or renamed the World)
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

          // STAGE 2B: What if the DM changed their `@username` AND also renamed the world later?
          // Check if `cleanOwner` is an old username in `world_slug_redirects`, or if `norm` is an old world slug for `cleanOwner`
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
                    (w) => w.owner_id === ownerIdFromHistory && slugify(w.name) === norm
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
          const matchingByName = allWorlds.filter((w) => slugify(w.name) === norm);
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
        { activeWorld: null, activeWorldPages: [], isLoading: false, error: msg },
        'Load World Failed'
      );
      return;
    }

    // Fetch lightweight index metadata for the sidebar scoped strictly to resolvedWorld.id
    const pagesRes = await this.supabase
      .from('world_pages')
      .select(
        'id, world_id, creator_id, title, subtitle, category, tags, is_private, trusted_user_ids, created_at, updated_at'
      )
      .eq('world_id', resolvedWorld.id)
      .order('updated_at', { ascending: false });

    const indexPages: WorldPageRecord[] = ((pagesRes.data ?? []) as Partial<WorldPageRecord>[]).map(
      (p) => ({
        id: p.id!,
        world_id: p.world_id!,
        creator_id: p.creator_id!,
        title: p.title ?? '',
        subtitle: p.subtitle ?? '',
        category: p.category ?? 'Note',
        tags: p.tags ?? [],
        content: '',
        infobox: [],
        is_private: Boolean(p.is_private),
        trusted_user_ids: p.trusted_user_ids ?? [],
        created_at: p.created_at ?? '',
        updated_at: p.updated_at ?? '',
        hasLoadedBody: false,
      })
    );

    this.patchState(
      {
        activeWorld: resolvedWorld,
        activeWorldPages: indexPages,
        isLoading: false,
        error: null,
      },
      'World & Sidebar Index Loaded'
    );

    if (initialPageParam) {
      await this.selectPage(initialPageParam);
    }
  }

  async selectPage(pageParam: string | null): Promise<void> {
    if (!pageParam) {
      this.patchState(
        { activePageId: null, activePageSecrets: [], isLoadingPage: false },
        'Select World Overview'
      );
      return;
    }

    // 1. Live Page lookup in activeWorldPages
    let existing = this.resolvePageFromParam(pageParam);

    // 2. Fallback: Check `page_slug_redirects` in case the page title was renamed
    const activeWorld = this.activeWorld();
    if (!existing && activeWorld) {
      const norm = pageParam.trim().toLowerCase();
      const pageRedirectRes = await this.supabase
        .from('page_slug_redirects')
        .select('page_id')
        .eq('world_id', activeWorld.id)
        .ilike('old_page_slug', norm)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const redirectedPageId = !pageRedirectRes.error ? pageRedirectRes.data?.page_id : null;
      if (redirectedPageId) {
        existing = this.activeWorldPages().find((p) => p.id === redirectedPageId);
      }
    }

    if (!existing) {
      this.patchState(
        { activePageId: null, activePageSecrets: [], isLoadingPage: false },
        'Page Not Found in World'
      );
      return;
    }

    const pageId = existing.id;
    if (this.activePageId() === pageId && existing.hasLoadedBody) {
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
      const fullRow = pageBodyRes.data as WorldPageRecord | null;
      const updatedPages = fullRow
        ? s.activeWorldPages.map((p) =>
            p.id === pageId ? { ...p, ...fullRow, hasLoadedBody: true } : p
          )
        : s.activeWorldPages;

      return {
        activeWorldPages: updatedPages,
        activePageSecrets: (secretsRes.data ?? []) as PageSecretBlock[],
        isLoadingPage: false,
      };
    }, 'Page Body & Secrets Loaded');
  }

  /**
   * Fetches a user's visible Worlds and lightweight metadata for all of their visible Pages for `/users/:username`.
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
      .select(
        'id, world_id, creator_id, title, subtitle, category, tags, is_private, trusted_user_ids, created_at, updated_at'
      )
      .in('world_id', worldIds)
      .order('updated_at', { ascending: false });

    const pages = ((pagesRes.data ?? []) as WorldPageRecord[])
      .map((page) => ({
        page,
        world: worldMap.get(page.world_id)!,
      }))
      .filter((item) => Boolean(item.world));

    return { worlds, pages };
  }

  async updateWorldOverview(
    worldId: string,
    updates: { name: string; tagline: string; system: string; overview: string; is_public: boolean }
  ): Promise<boolean> {
    this.patchState({ isLoading: true, error: null }, 'Update World Overview');

    const { data, error } = await this.supabase
      .from('worlds')
      .update({
        name: updates.name.trim(),
        tagline: updates.tagline.trim(),
        system: updates.system.trim(),
        overview: updates.overview.trim(),
        is_public: updates.is_public,
        updated_at: new Date().toISOString(),
      })
      .eq('id', worldId)
      .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
      .single();

    if (error || !data) {
      const msg = error?.message ?? 'Could not save world changes.';
      this.patchState({ isLoading: false, error: msg }, 'Update World Failed');
      this.toast.error(msg);
      return false;
    }

    this.patchState({ activeWorld: data as WorldRecord, isLoading: false }, 'World Updated');
    this.toast.info('World overview updated.');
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
    secretHeading?: string;
    secretContent?: string;
  }): Promise<WorldPageRecord | null> {
    const userId = this.auth.user()?.id;
    if (!userId) return null;

    const cleanTitle = input.title.trim();
    const cleanCategory = input.category.trim() || 'Note';

    if (cleanTitle.length < 2) {
      this.toast.error('Page title must be at least 2 characters.');
      return null;
    }

    this.patchState({ isLoading: true, error: null }, 'Create World Page');

    const basePayload = {
      world_id: input.worldId,
      creator_id: userId,
      title: cleanTitle,
      subtitle: input.subtitle.trim(),
      category: cleanCategory,
      tags: input.tags,
      content: input.content.trim(),
      is_private: input.is_private,
    };

    let { data, error } = await this.supabase
      .from('world_pages')
      .insert({ ...basePayload, infobox: input.infobox ?? [] })
      .select('*')
      .single();

    if (error && error.message.includes('infobox')) {
      const retry = await this.supabase
        .from('world_pages')
        .insert(basePayload)
        .select('*')
        .single();
      data = retry.data ? { ...retry.data, infobox: input.infobox ?? [] } : null;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Failed to create page.';
      this.patchState({ isLoading: false, error: msg }, 'Create Page Failed');
      this.toast.error(msg);
      return null;
    }

    const createdPage: WorldPageRecord = { ...(data as WorldPageRecord), hasLoadedBody: true };
    const secrets: PageSecretBlock[] = [];

    if (!this.isRichTextEmpty(input.secretContent)) {
      const { data: secretRow } = await this.supabase
        .from('world_page_secrets')
        .insert({
          page_id: createdPage.id,
          world_id: input.worldId,
          creator_id: userId,
          heading: input.secretHeading?.trim() || 'Secret Notes',
          content: (input.secretContent ?? '').trim(),
        })
        .select('*')
        .single();

      if (secretRow) {
        secrets.push(secretRow as PageSecretBlock);
      }
    }

    this.patchState(
      (s) => ({
        activeWorldPages: [createdPage, ...s.activeWorldPages],
        activePageId: createdPage.id,
        activePageSecrets: secrets,
        isLoading: false,
      }),
      `Page Created (${createdPage.category}: ${createdPage.title})`
    );

    this.toast.info(`${createdPage.category} "${createdPage.title}" created.`);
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
      secretContent?: string;
    }
  ): Promise<boolean> {
    const userId = this.auth.user()?.id;
    const worldId = this.activeWorld()?.id;
    if (!userId || !worldId) return false;

    this.patchState({ isLoading: true, error: null }, 'Update World Page');

    const baseUpdates = {
      title: updates.title.trim(),
      subtitle: updates.subtitle.trim(),
      category: updates.category.trim() || 'Note',
      tags: updates.tags,
      content: updates.content.trim(),
      is_private: updates.is_private,
      updated_at: new Date().toISOString(),
    };

    let { data, error } = await this.supabase
      .from('world_pages')
      .update({ ...baseUpdates, infobox: updates.infobox ?? [] })
      .eq('id', pageId)
      .select('*')
      .single();

    if (error && error.message.includes('infobox')) {
      const retry = await this.supabase
        .from('world_pages')
        .update(baseUpdates)
        .eq('id', pageId)
        .select('*')
        .single();
      data = retry.data ? { ...retry.data, infobox: updates.infobox ?? [] } : null;
      error = retry.error;
    }

    if (error || !data) {
      const msg = error?.message ?? 'Failed to update page.';
      this.patchState({ isLoading: false, error: msg }, 'Update Page Failed');
      this.toast.error(msg);
      return false;
    }

    let nextSecrets = [...this.activePageSecrets()];
    if (updates.secretContent !== undefined) {
      const cleanSecret = updates.secretContent.trim();
      const existingSecret = nextSecrets[0];

      if (!this.isRichTextEmpty(cleanSecret)) {
        if (existingSecret) {
          const { data: updatedSecret } = await this.supabase
            .from('world_page_secrets')
            .update({ content: cleanSecret })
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

    const updated: WorldPageRecord = { ...(data as WorldPageRecord), hasLoadedBody: true };
    this.patchState(
      (s) => ({
        activeWorldPages: s.activeWorldPages.map((p) => (p.id === pageId ? updated : p)),
        activePageSecrets: nextSecrets,
        isLoading: false,
      }),
      'Page Updated'
    );
    this.toast.info(`Saved changes to "${updated.title}".`);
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
