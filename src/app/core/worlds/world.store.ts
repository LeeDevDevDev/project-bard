import { computed, inject, Injectable } from '@angular/core';
import { AuthStore, UserProfile } from '../auth/auth.store';
import { SignalStore } from '../state/signal-store';
import { SupabaseService } from '../supabase/supabase.service';
import { ToastStore } from '../ui/toast.store';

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

export interface CampaignRecord {
  id: string;
  world_id: string;
  creator_id: string;
  name: string;
  summary: string;
  status: 'Active' | 'Planning' | 'Completed';
  created_at: string;
}

export interface WorldState {
  myWorlds: WorldRecord[];
  communityWorlds: WorldRecord[];
  activeWorld: WorldRecord | null;
  activeWorldCampaigns: CampaignRecord[];
  hasLoadedDashboard: boolean;
  isLoading: boolean;
  error: string | null;
}

const INITIAL_WORLD_STATE: WorldState = {
  myWorlds: [],
  communityWorlds: [],
  activeWorld: null,
  activeWorldCampaigns: [],
  hasLoadedDashboard: false,
  isLoading: false,
  error: null,
};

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
  readonly activeWorldCampaigns = this.select((s) => s.activeWorldCampaigns);
  readonly hasLoadedDashboard = this.select((s) => s.hasLoadedDashboard);
  readonly isLoading = this.select((s) => s.isLoading);
  readonly error = this.select((s) => s.error);

  readonly showDashboardSkeleton = computed(
    () => !this.hasLoadedDashboard() || (this.isLoading() && this.myWorlds().length === 0)
  );

  readonly isActiveWorldOwner = computed(() => {
    const userId = this.auth.user()?.id;
    const worldOwnerId = this.activeWorld()?.owner_id;
    return Boolean(userId && worldOwnerId && userId === worldOwnerId);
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
        activeWorldCampaigns: [],
        isLoading: false,
        error: null,
      }),
      'World Created'
    );
    this.toast.info(`World "${created.name}" forged!`);
    return created;
  }

  async loadWorldById(worldId: string): Promise<void> {
    this.patchState({ isLoading: true, error: null }, `Load World (${worldId})`);

    const [worldRes, campaignsRes] = await Promise.all([
      this.supabase
        .from('worlds')
        .select('*, owner:profiles!worlds_owner_id_fkey(username, display_name, avatar_url)')
        .eq('id', worldId)
        .maybeSingle(),
      this.supabase
        .from('campaigns')
        .select('*')
        .eq('world_id', worldId)
        .order('created_at', { ascending: false }),
    ]);

    if (worldRes.error || !worldRes.data) {
      const msg = worldRes.error?.message ?? 'World not found or access denied.';
      this.patchState(
        { activeWorld: null, activeWorldCampaigns: [], isLoading: false, error: msg },
        'Load World Failed'
      );
      return;
    }

    this.patchState(
      {
        activeWorld: worldRes.data as WorldRecord,
        activeWorldCampaigns: (campaignsRes.data ?? []) as CampaignRecord[],
        isLoading: false,
        error: null,
      },
      'World & Campaigns Loaded'
    );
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
    this.toast.info('World chronicle updated.');
    return true;
  }

  async createCampaignInWorld(input: {
    worldId: string;
    name: string;
    summary: string;
    status: 'Active' | 'Planning' | 'Completed';
  }): Promise<CampaignRecord | null> {
    const userId = this.auth.user()?.id;
    if (!userId) return null;

    const cleanName = input.name.trim();
    if (cleanName.length < 2) {
      this.toast.error('Campaign name must be at least 2 characters.');
      return null;
    }

    this.patchState({ isLoading: true, error: null }, 'Create Campaign in World');

    const { data, error } = await this.supabase
      .from('campaigns')
      .insert({
        world_id: input.worldId,
        creator_id: userId,
        name: cleanName,
        summary: input.summary.trim(),
        status: input.status,
      })
      .select('*')
      .single();

    if (error || !data) {
      const msg = error?.message ?? 'Failed to create campaign.';
      this.patchState({ isLoading: false, error: msg }, 'Create Campaign Failed');
      this.toast.error(msg);
      return null;
    }

    const created = data as CampaignRecord;
    this.patchState(
      (s) => ({
        activeWorldCampaigns: [created, ...s.activeWorldCampaigns],
        isLoading: false,
      }),
      'Campaign Created'
    );
    this.toast.info(`Campaign "${created.name}" added to ${this.activeWorld()?.name ?? 'World'}!`);
    return created;
  }
}
