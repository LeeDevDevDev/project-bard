-- ============================================================================
-- BARD DATABASE SETUP — PART 1: TABLES & INDEXES
-- Run order: 1. tables.sql -> 2. views_and_policies.sql -> 3. functions_and_triggers.sql -> 4. storage.sql
-- ============================================================================

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  avatar_url text,
  bio text not null default '',
  is_onboarded boolean not null default false,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[a-z0-9_]{3,24}$')
);

create index if not exists profiles_username_idx on public.profiles (username);

-- 2. Creator Follows
create table if not exists public.user_follows (
  follower_id uuid not null
    constraint user_follows_follower_id_fkey references public.profiles(id) on delete cascade,
  following_id uuid not null
    constraint user_follows_following_id_fkey references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint user_follows_no_self_follow check (follower_id <> following_id)
);

create index if not exists idx_user_follows_follower on public.user_follows (follower_id, created_at desc);
create index if not exists idx_user_follows_following on public.user_follows (following_id, created_at desc);

-- 3. Worlds
create table if not exists public.worlds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null
    constraint worlds_owner_id_fkey references public.profiles(id) on delete cascade,
  name text not null,
  slug text,
  tagline text not null default '',
  system text not null default 'D&D 5e',
  overview text not null default '',
  is_public boolean not null default true,
  allow_member_page_creation boolean not null default false,
  member_ids uuid[] not null default '{}',
  trusted_member_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists worlds_owner_id_idx on public.worlds (owner_id);
create index if not exists idx_worlds_owner_slug on public.worlds (owner_id, slug);
create index if not exists idx_worlds_slug on public.worlds (slug);

-- 4. Owner-Isolated World Invite Tokens
create table if not exists public.world_invite_tokens (
  world_id uuid primary key references public.worlds(id) on delete cascade,
  invite_token text unique not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_world_invite_tokens_token on public.world_invite_tokens (invite_token);

-- 5. Direct @username World Invitations
create table if not exists public.world_member_invites (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  invited_user_id uuid not null
    constraint world_member_invites_invited_user_id_fkey references public.profiles(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'trusted')),
  created_at timestamptz not null default now(),
  unique (world_id, invited_user_id)
);

create index if not exists idx_world_member_invites_user on public.world_member_invites (invited_user_id, created_at desc);
create index if not exists idx_world_member_invites_world on public.world_member_invites (world_id, created_at desc);

-- 6. Unified Wiki Pages & Notes
create table if not exists public.world_pages (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  slug text,
  subtitle text not null default '',
  category text not null default 'Note',
  tags text[] not null default '{}',
  content text not null default '',
  infobox jsonb not null default '[]'::jsonb,
  is_private boolean not null default false,
  is_draft boolean not null default false,
  trusted_user_ids uuid[] not null default '{}',
  editor_user_ids uuid[] not null default '{}',
  allow_all_members_edit boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists world_pages_world_id_idx on public.world_pages (world_id);
create index if not exists idx_world_pages_world_slug on public.world_pages (world_id, slug);
create index if not exists idx_world_pages_world_category on public.world_pages (world_id, category, updated_at desc);

-- 7. Classified Page Secret Notes
create table if not exists public.world_page_secrets (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.world_pages(id) on delete cascade,
  world_id uuid not null references public.worlds(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  heading text not null default 'DM Secret',
  content text not null default '',
  trusted_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists world_page_secrets_page_id_idx on public.world_page_secrets (page_id);

-- 8. World & Username Rename Redirects
create table if not exists public.world_slug_redirects (
  id uuid primary key default gen_random_uuid(),
  old_username text not null,
  old_world_slug text not null,
  world_id uuid not null
    constraint world_slug_redirects_world_id_fkey references public.worlds(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (old_username, old_world_slug, world_id)
);

create index if not exists idx_world_slug_redirects_lookup
  on public.world_slug_redirects (lower(old_username), lower(old_world_slug), created_at desc);

-- 9. Page Title Rename Redirects
create table if not exists public.page_slug_redirects (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  old_page_slug text not null,
  page_id uuid not null references public.world_pages(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (world_id, old_page_slug, page_id)
);

create index if not exists idx_page_slug_redirects_lookup
  on public.page_slug_redirects (world_id, lower(old_page_slug), created_at desc);
