import { inject, Injectable } from '@angular/core';
import { AuthChangeEvent, AuthError, PostgrestError, Session } from '@supabase/supabase-js';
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
      .maybeSingle();

    if (error || !data) return null;
    return data as UserProfile;
  }

  async upsertProfile(
    basePayload: SaveProfilePayload,
    isPrivate: boolean
  ): Promise<{ data: UserProfile | null; error: PostgrestError | null }> {
    let { data, error } = await this.supabase
      .from('profiles')
      .upsert(
        {
          ...basePayload,
          is_private: isPrivate,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    // Graceful fallback if `is_private` column has not been migrated yet
    if (error && error.message?.includes('is_private')) {
      const retry = await this.supabase
        .from('profiles')
        .upsert(basePayload, { onConflict: 'id' })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    return { data: (data as UserProfile | null) ?? null, error };
  }

  async fetchProfileByUsername(cleanUsername: string): Promise<UserProfile | null> {
    if (!cleanUsername) return null;

    // 1. Live username lookup first (GitHub priority)
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (!error && data) {
      return data as UserProfile;
    }

    // 2. Fallback: check `world_slug_redirects` in case this user recently changed their handle
    const redirectRes = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_username', cleanUsername)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!redirectRes.error && redirectRes.data?.world_id) {
      const worldOwnerRes = await this.supabase
        .from('worlds')
        .select('owner_id')
        .eq('id', redirectRes.data.world_id)
        .maybeSingle();

      if (worldOwnerRes.data?.owner_id) {
        return this.fetchProfileById(worldOwnerRes.data.owner_id);
      }
    }

    return null;
  }

  async searchProfiles(cleanQuery: string): Promise<UserProfile[]> {
    if (!cleanQuery) return [];

    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .or(`username.ilike.%${cleanQuery}%,display_name.ilike.%${cleanQuery}%`)
      .limit(8);

    if (error || !data) return [];
    return data as UserProfile[];
  }
}
