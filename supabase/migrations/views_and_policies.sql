-- ============================================================================
-- BARD DATABASE SETUP — PART 2: ROW-LEVEL SECURITY POLICIES & VIEWS
-- Run after: tables.sql
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_follows enable row level security;
alter table public.worlds enable row level security;
alter table public.world_invite_tokens enable row level security;
alter table public.world_member_invites enable row level security;
alter table public.world_pages enable row level security;
alter table public.world_page_secrets enable row level security;
alter table public.world_slug_redirects enable row level security;
alter table public.page_slug_redirects enable row level security;

-- 1. Profiles Policies
drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
create policy "Public profiles are viewable by everyone"
  on public.profiles for select using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. User Follows Policies
drop policy if exists "Authenticated users can read follows" on public.user_follows;
create policy "Authenticated users can read follows"
  on public.user_follows for select to authenticated using (true);

drop policy if exists "Users can follow other users" on public.user_follows;
create policy "Users can follow other users"
  on public.user_follows for insert to authenticated
  with check (auth.uid() = follower_id and follower_id <> following_id);

drop policy if exists "Users can unfollow users" on public.user_follows;
create policy "Users can unfollow users"
  on public.user_follows for delete to authenticated
  using (auth.uid() = follower_id);

-- 3. Worlds Policies
drop policy if exists "Users can view public worlds or their own worlds" on public.worlds;
create policy "Users can view public worlds or their own worlds"
  on public.worlds for select
  using (
    is_public = true
    or auth.uid() = owner_id
    or auth.uid() = any(member_ids)
    or auth.uid() = any(trusted_member_ids)
  );

drop policy if exists "Users can create their own worlds" on public.worlds;
create policy "Users can create their own worlds"
  on public.worlds for insert with check (auth.uid() = owner_id);

drop policy if exists "Owners can update their worlds" on public.worlds;
create policy "Owners can update their worlds"
  on public.worlds for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "World owners can delete worlds" on public.worlds;
create policy "World owners can delete worlds"
  on public.worlds for delete to authenticated
  using (auth.uid() = owner_id);

-- 4. Owner-Only Invite Tokens Policies
drop policy if exists "Only world owner can view invite token" on public.world_invite_tokens;
create policy "Only world owner can view invite token"
  on public.world_invite_tokens for select to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_invite_tokens.world_id and w.owner_id = auth.uid()));

drop policy if exists "Only world owner can insert invite token" on public.world_invite_tokens;
create policy "Only world owner can insert invite token"
  on public.world_invite_tokens for insert to authenticated
  with check (exists (select 1 from public.worlds w where w.id = world_invite_tokens.world_id and w.owner_id = auth.uid()));

drop policy if exists "Only world owner can update invite token" on public.world_invite_tokens;
create policy "Only world owner can update invite token"
  on public.world_invite_tokens for update to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_invite_tokens.world_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from public.worlds w where w.id = world_invite_tokens.world_id and w.owner_id = auth.uid()));

-- 5. Direct World Member Invites Policies
drop policy if exists "Invited user or world owner can view direct world invites" on public.world_member_invites;
create policy "Invited user or world owner can view direct world invites"
  on public.world_member_invites for select to authenticated
  using (
    auth.uid() = invited_user_id
    or exists (select 1 from public.worlds w where w.id = world_member_invites.world_id and w.owner_id = auth.uid())
  );

drop policy if exists "World owner can create direct world invites" on public.world_member_invites;
create policy "World owner can create direct world invites"
  on public.world_member_invites for insert to authenticated
  with check (
    auth.uid() = invited_by
    and invited_user_id <> auth.uid()
    and exists (select 1 from public.worlds w where w.id = world_member_invites.world_id and w.owner_id = auth.uid())
  );

drop policy if exists "World owner can update direct world invite role" on public.world_member_invites;
create policy "World owner can update direct world invite role"
  on public.world_member_invites for update to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_member_invites.world_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from public.worlds w where w.id = world_member_invites.world_id and w.owner_id = auth.uid()));

drop policy if exists "Invited user or world owner can delete direct world invites" on public.world_member_invites;
create policy "Invited user or world owner can delete direct world invites"
  on public.world_member_invites for delete to authenticated
  using (
    auth.uid() = invited_user_id
    or exists (select 1 from public.worlds w where w.id = world_member_invites.world_id and w.owner_id = auth.uid())
  );

-- 6. World Pages Policies
drop policy if exists "Users can view accessible world pages" on public.world_pages;
create policy "Users can view accessible world pages"
  on public.world_pages for select
  using (
    exists (
      select 1 from public.worlds w
      where w.id = world_pages.world_id
        and (
          w.owner_id = auth.uid()
          or (
            coalesce(world_pages.is_draft, false) = false
            and not ('__draft__' = any(coalesce(world_pages.tags, '{}'::text[])))
            and (
              auth.uid() = world_pages.creator_id
              or (
                (w.is_public = true or auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
                and (
                  world_pages.is_private = false
                  or auth.uid() = any(w.trusted_member_ids)
                  or auth.uid() = any(world_pages.trusted_user_ids)
                  or auth.uid() = any(world_pages.editor_user_ids)
                  or (
                    world_pages.allow_all_members_edit = true
                    and (auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
                  )
                )
              )
            )
          )
        )
    )
  );

drop policy if exists "Authorized users can insert world pages" on public.world_pages;
create policy "Authorized users can insert world pages"
  on public.world_pages for insert to authenticated
  with check (
    auth.uid() = creator_id
    and exists (
      select 1 from public.worlds w
      where w.id = world_pages.world_id
        and (
          w.owner_id = auth.uid()
          or (w.allow_member_page_creation = true and (auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids)))
        )
    )
  );

drop policy if exists "Authorized users can update world pages" on public.world_pages;
create policy "Authorized users can update world pages"
  on public.world_pages for update to authenticated
  using (
    exists (
      select 1 from public.worlds w
      where w.id = world_pages.world_id
        and (
          w.owner_id = auth.uid()
          or (
            (auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
            and (
              world_pages.allow_all_members_edit = true
              or auth.uid() = any(world_pages.editor_user_ids)
              or auth.uid() = world_pages.creator_id
            )
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.worlds w
      where w.id = world_pages.world_id
        and (
          w.owner_id = auth.uid()
          or (
            (auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
            and (
              world_pages.allow_all_members_edit = true
              or auth.uid() = any(world_pages.editor_user_ids)
              or auth.uid() = world_pages.creator_id
            )
          )
        )
    )
  );

drop policy if exists "World owners can delete pages" on public.world_pages;
create policy "World owners can delete pages"
  on public.world_pages for delete to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_pages.world_id and w.owner_id = auth.uid()));

-- 7. Classified Page Secrets Policies
drop policy if exists "Trusted users and owner can view secret notes" on public.world_page_secrets;
create policy "Trusted users and owner can view secret notes"
  on public.world_page_secrets for select
  using (
    auth.uid() = creator_id
    or auth.uid() = any(trusted_user_ids)
    or exists (
      select 1 from public.worlds w
      where w.id = world_page_secrets.world_id
        and (w.owner_id = auth.uid() or auth.uid() = any(w.trusted_member_ids))
    )
  );

drop policy if exists "World owner can insert page secrets" on public.world_page_secrets;
create policy "World owner can insert page secrets"
  on public.world_page_secrets for insert to authenticated
  with check (exists (select 1 from public.worlds w where w.id = world_page_secrets.world_id and w.owner_id = auth.uid()));

drop policy if exists "World owner can update page secrets" on public.world_page_secrets;
create policy "World owner can update page secrets"
  on public.world_page_secrets for update to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_page_secrets.world_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from public.worlds w where w.id = world_page_secrets.world_id and w.owner_id = auth.uid()));

drop policy if exists "World owner can delete page secrets" on public.world_page_secrets;
create policy "World owner can delete page secrets"
  on public.world_page_secrets for delete to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_page_secrets.world_id and w.owner_id = auth.uid()));

-- 8. Slug Redirects Policies
drop policy if exists "World redirects follow target world visibility" on public.world_slug_redirects;
create policy "World redirects follow target world visibility"
  on public.world_slug_redirects for select to authenticated
  using (
    exists (
      select 1 from public.worlds w
      where w.id = world_slug_redirects.world_id
        and (w.is_public = true or w.owner_id = auth.uid() or auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
    )
  );

drop policy if exists "Page redirects follow target page visibility" on public.page_slug_redirects;
create policy "Page redirects follow target page visibility"
  on public.page_slug_redirects for select to authenticated
  using (
    exists (
      select 1 from public.world_pages p
      join public.worlds w on w.id = p.world_id
      where p.id = page_slug_redirects.page_id
        and (
          w.owner_id = auth.uid()
          or (
            (w.is_public = true or auth.uid() = any(w.member_ids) or auth.uid() = any(w.trusted_member_ids))
            and (p.is_private = false or auth.uid() = any(p.trusted_user_ids) or auth.uid() = any(w.trusted_member_ids))
          )
        )
    )
  );

-- 9. SECURITY INVOKER Views
drop view if exists public.worlds_directory_view;
create or replace view public.worlds_directory_view
with (security_invoker = true)
as
select
  w.id,
  w.owner_id,
  w.name,
  w.slug,
  w.tagline,
  w.system,
  w.overview,
  w.is_public,
  w.allow_member_page_creation,
  w.member_ids,
  w.trusted_member_ids,
  t.invite_token,
  w.created_at,
  w.updated_at,
  jsonb_build_object(
    'username', p.username,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url
  ) as owner
from public.worlds w
left join public.profiles p on p.id = w.owner_id
left join public.world_invite_tokens t on t.world_id = w.id;

grant select on public.worlds_directory_view to anon, authenticated;

drop view if exists public.world_pages_summary_view;
create or replace view public.world_pages_summary_view
with (security_invoker = true)
as
select
  p.id,
  p.world_id,
  p.creator_id,
  p.title,
  p.slug,
  p.subtitle,
  p.category,
  p.tags,
  p.is_private,
  p.is_draft,
  p.trusted_user_ids,
  p.editor_user_ids,
  p.allow_all_members_edit,
  p.created_at,
  p.updated_at
from public.world_pages p;

grant select on public.world_pages_summary_view to anon, authenticated;
