import { inject, Injectable } from '@angular/core';
import { AuthChangeEvent, AuthError, PostgrestError, Session } from '@supabase/supabase-js';
import { ProfileRow } from '../supabase/database.types';
import { SupabaseService } from '../supabase/supabase.service';
import { UserProfile } from './auth.store';

export interface SaveProfilePayload {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  is_onboarded: boolean;
  updated_at: string;
}

@Injectable({
  providedIn: 'root',
})
export class AuthApiService {
  private readonly supabase = inject(SupabaseService).client;

  async getSession(): Promise<{ session: Session | null; error: AuthError | null }> {
    const { data, error } = await this.supabase.auth.getSession();
    return { session: data.session ?? null, error };
  }

  onAuthStateChange(
    callback: (event: AuthChangeEvent, session: Session | null) => void | Promise<void>
  ): void {
    this.supabase.auth.onAuthStateChange(callback);
  }

  async signInWithGoogle(): Promise<{ error: AuthError | null }> {
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });
    return { error };
  }

  async signInWithEmail(email: string, password: string): Promise<{ error: AuthError | null }> {
    const { error } = await this.supabase.auth.signInWithPassword({ email, password });
    return { error };
  }

  async signUpWithEmail(email: string, password: string): Promise<{ error: AuthError | null }> {
    const { error } = await this.supabase.auth.signUp({ email, password });
    return { error };
  }

  async signOut(): Promise<void> {
    await this.supabase.auth.signOut();
  }

  async fetchProfileById(userId: string): Promise<UserProfile | null> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle<ProfileRow>();

    if (error || !data) return null;
    return data;
  }

  async upsertProfile(
    basePayload: SaveProfilePayload,
    isPrivate: boolean
  ): Promise<{ data: UserProfile | null; error: PostgrestError | null }> {
    const { data, error } = await this.supabase
      .from('profiles')
      .upsert(
        {
          ...basePayload,
          is_private: isPrivate,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single<ProfileRow>();

    return { data: data ?? null, error };
  }

  async fetchProfileByUsername(cleanUsername: string): Promise<UserProfile | null> {
    if (!cleanUsername) return null;

    // 1. Live username lookup first (GitHub priority)
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .ilike('username', cleanUsername)
      .maybeSingle<ProfileRow>();

    if (!error && data) {
      return data;
    }

    // 2. Single-query relational join fallback via `world_slug_redirects -> worlds -> profiles`
    const redirectRes = await this.supabase
      .from('world_slug_redirects')
      .select(
        'world:worlds!world_slug_redirects_world_id_fkey(owner:profiles!worlds_owner_id_fkey(*))'
      )
      .ilike('old_username', cleanUsername)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<{
        world: { owner: ProfileRow | ProfileRow[] | null } | null;
      }>();

    if (!redirectRes.error && redirectRes.data?.world?.owner) {
      const owner = redirectRes.data.world.owner;
      return Array.isArray(owner) ? (owner[0] ?? null) : owner;
    }

    return null;
  }

  async searchProfiles(cleanQuery: string): Promise<UserProfile[]> {
    const safeQuery = cleanQuery.replace(/[%_,()]/g, '').trim();
    if (!safeQuery) return [];

    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .or(`username.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`)
      .limit(8)
      .returns<ProfileRow[]>();

    if (error || !data) return [];
    return data;
  }
}
