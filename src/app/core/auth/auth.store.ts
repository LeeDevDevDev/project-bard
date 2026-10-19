import { computed, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Session, User } from '@supabase/supabase-js';
import { SignalStore } from '../state/signal-store';
import { SupabaseService } from '../supabase/supabase.service';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  is_onboarded: boolean;
  is_private?: boolean;
  updated_at?: string;
}

export interface AuthState {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;
}

const INITIAL_AUTH_STATE: AuthState = {
  session: null,
  user: null,
  profile: null,
  isInitialized: false,
  isLoading: true,
  error: null,
};

@Injectable({
  providedIn: 'root',
})
export class AuthStore extends SignalStore<AuthState> {
  private readonly supabase = inject(SupabaseService).client;
  private readonly router = inject(Router);
  private initPromise: Promise<void> | null = null;

  // Selectors
  readonly session = this.select((s) => s.session);
  readonly user = this.select((s) => s.user);
  readonly profile = this.select((s) => s.profile);
  readonly isInitialized = this.select((s) => s.isInitialized);
  readonly isLoading = this.select((s) => s.isLoading);
  readonly error = this.select((s) => s.error);

  readonly isAuthenticated = computed(() => Boolean(this.user()));
  readonly needsOnboarding = computed(() => {
    const u = this.user();
    const p = this.profile();
    return Boolean(u) && (!p || !p.is_onboarded);
  });

  readonly displayName = computed(() => {
    const p = this.profile();
    if (p?.display_name) return p.display_name;
    const u = this.user();
    return (
      (u?.user_metadata?.['full_name'] as string) ||
      (u?.user_metadata?.['name'] as string) ||
      u?.email?.split('@')[0] ||
      'Chronicler'
    );
  });

  readonly username = computed(() => this.profile()?.username ?? '');

  readonly avatarUrl = computed(() => {
    const p = this.profile();
    if (p?.avatar_url) return p.avatar_url;
    const u = this.user();
    return (
      (u?.user_metadata?.['avatar_url'] as string) ||
      (u?.user_metadata?.['picture'] as string) ||
      null
    );
  });

  constructor() {
    super('AuthStore', INITIAL_AUTH_STATE);
    this.ensureInitialized();
  }

  ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initAuth();
    }
    return this.initPromise;
  }

  private async initAuth(): Promise<void> {
    const { data, error } = await this.supabase.auth.getSession();

    if (error) {
      this.patchState(
        { error: error.message, isInitialized: true, isLoading: false },
        'Init Session Error'
      );
    } else if (data.session?.user) {
      const profile = await this.fetchProfile(data.session.user.id);
      this.patchState(
        {
          session: data.session,
          user: data.session.user,
          profile,
          isInitialized: true,
          isLoading: false,
          error: null,
        },
        'Session Restored'
      );
    } else {
      this.patchState(
        { session: null, user: null, profile: null, isInitialized: true, isLoading: false },
        'No Active Session'
      );
    }

    this.supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'INITIAL_SESSION') return;

      if (session?.user) {
        const wasAlreadySignedIn = this.user()?.id === session.user.id;
        const profile =
          wasAlreadySignedIn && this.profile()
            ? this.profile()
            : await this.fetchProfile(session.user.id);

        this.patchState(
          {
            session,
            user: session.user,
            profile,
            isLoading: false,
            error: null,
          },
          `Auth Event: ${event}`
        );

        // Supabase emits SIGNED_IN whenever the browser tab regains focus.
        // Only redirect when transitioning from signed-out -> signed-in, or if still on /login.
        if (event === 'SIGNED_IN' && (!wasAlreadySignedIn || this.router.url.startsWith('/login'))) {
          const target = profile?.is_onboarded ? '/dashboard' : '/onboarding';
          this.router.navigateByUrl(target);
        }
      } else {
        this.patchState(
          { session: null, user: null, profile: null, isLoading: false, error: null },
          `Auth Event: ${event}`
        );
        if (event === 'SIGNED_OUT') {
          this.router.navigateByUrl('/login');
        }
      }
    });
  }

  private async fetchProfile(userId: string): Promise<UserProfile | null> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) return null;
    return data as UserProfile;
  }

  clearError(): void {
    this.patchState({ error: null }, 'Clear Error');
  }

  async signInWithGoogle(): Promise<void> {
    this.patchState({ isLoading: true, error: null }, 'Google Sign-In Requested');
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });

    if (error) {
      this.patchState({ isLoading: false, error: error.message }, 'Google Sign-In Failed');
    }
  }

  async signInWithEmail(email: string, password: string): Promise<boolean> {
    this.patchState({ isLoading: true, error: null }, 'Email Sign-In Requested');
    const { error } = await this.supabase.auth.signInWithPassword({ email, password });

    if (error) {
      this.patchState({ isLoading: false, error: error.message }, 'Email Sign-In Failed');
      return false;
    }
    return true;
  }

  async signUpWithEmail(email: string, password: string): Promise<boolean> {
    this.patchState({ isLoading: true, error: null }, 'Email Sign-Up Requested');
    const { error } = await this.supabase.auth.signUp({ email, password });

    if (error) {
      this.patchState({ isLoading: false, error: error.message }, 'Email Sign-Up Failed');
      return false;
    }
    this.patchState({ isLoading: false }, 'Email Sign-Up Succeeded');
    return true;
  }

  async saveProfile(input: {
    username: string;
    display_name: string;
    bio: string;
    is_private?: boolean;
  }): Promise<boolean> {
    const currentUser = this.user();
    if (!currentUser) return false;

    const cleanUsername = input.username.trim().toLowerCase().replace(/^@/, '');
    const cleanDisplayName = input.display_name.trim();
    const cleanBio = input.bio.trim();
    const isPrivate = input.is_private ?? this.profile()?.is_private ?? false;

    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      this.patchState(
        {
          error:
            'Handle must be 3–24 characters using only lowercase letters, numbers, or underscores.',
        },
        'Profile Validation Failed'
      );
      return false;
    }

    if (cleanDisplayName.length < 2 || cleanDisplayName.length > 50) {
      this.patchState(
        { error: 'Display name must be between 2 and 50 characters.' },
        'Profile Validation Failed'
      );
      return false;
    }

    this.patchState({ isLoading: true, error: null }, 'Save Profile Requested');

    const basePayload = {
      id: currentUser.id,
      username: cleanUsername,
      display_name: cleanDisplayName,
      avatar_url: this.avatarUrl(),
      bio: cleanBio,
      is_onboarded: true,
      updated_at: new Date().toISOString(),
    };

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

    if (error) {
      const msg =
        error.code === '23505'
          ? `@${cleanUsername} is already taken. Try a different handle.`
          : error.message;
      this.patchState({ isLoading: false, error: msg }, 'Save Profile Failed');
      return false;
    }

    this.patchState(
      { profile: data as UserProfile, isLoading: false, error: null },
      'Profile Saved'
    );
    return true;
  }

  async fetchProfileByUsername(usernameParam: string): Promise<UserProfile | null> {
    const clean = (usernameParam ?? '').trim().toLowerCase().replace(/^@/, '');
    if (!clean) return null;

    // 1. Live username lookup first (GitHub priority)
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .ilike('username', clean)
      .maybeSingle();

    if (!error && data) {
      return data as UserProfile;
    }

    // 2. Fallback: check `world_slug_redirects` in case this user recently changed their handle
    const redirectRes = await this.supabase
      .from('world_slug_redirects')
      .select('world_id')
      .ilike('old_username', clean)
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
        return this.fetchProfile(worldOwnerRes.data.owner_id);
      }
    }

    return null;
  }

  async searchProfiles(query: string): Promise<UserProfile[]> {
    const clean = query.trim().toLowerCase().replace(/^@/, '');
    if (!clean) return [];

    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .or(`username.ilike.%${clean}%,display_name.ilike.%${clean}%`)
      .limit(8);

    if (error || !data) return [];
    return data as UserProfile[];
  }

  async signOut(): Promise<void> {
    this.patchState({ isLoading: true, error: null }, 'Sign Out Requested');
    await this.supabase.auth.signOut();
  }
}
