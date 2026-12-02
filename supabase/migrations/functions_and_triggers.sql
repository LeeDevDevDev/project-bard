-- ============================================================================
-- BARD DATABASE SETUP — PART 3: FUNCTIONS, TRIGGERS & RPCs
-- Run after: tables.sql & views_and_policies.sql
-- ============================================================================

-- 1. Pure Helpers
create or replace function public.slugify(raw_text text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      regexp_replace(
        regexp_replace(
          regexp_replace(lower(trim(coalesce(raw_text, ''))), '[''’]', '', 'g'),
          '[^a-z0-9]+', '-', 'g'
        ),
        '^-+|-+$', '', 'g'
      ),
      ''
    ),
    'untitled'
  );
$$;

create or replace function public.is_rich_text_empty(raw_html text)
returns boolean
language sql
immutable
as $$
  select (
    raw_html is null
    or (raw_html !~* '<img\y' and trim(regexp_replace(raw_html, '<[^>]*>', '', 'g')) = '')
  );
$$;

-- 2. Slug Sync & Invite Token Provisioning Triggers
create or replace function public.handle_world_slug_sync()
returns trigger language plpgsql as $$
begin
  new.slug := public.slugify(new.name);
  return new;
end;
$$;

drop trigger if exists trg_worlds_set_slug on public.worlds;
create trigger trg_worlds_set_slug
  before insert or update of name on public.worlds
  for each row execute function public.handle_world_slug_sync();

create or replace function public.handle_world_page_slug_sync()
returns trigger language plpgsql as $$
begin
  new.slug := public.slugify(new.title);
  return new;
end;
$$;

drop trigger if exists trg_world_pages_set_slug on public.world_pages;
create trigger trg_world_pages_set_slug
  before insert or update of title on public.world_pages
  for each row execute function public.handle_world_page_slug_sync();

create or replace function public.handle_world_created_invite_token()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.world_invite_tokens (world_id, invite_token, updated_at)
  values (new.id, substr(replace(gen_random_uuid()::text, '-', ''), 1, 16), now())
  on conflict (world_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_worlds_create_invite_token on public.worlds;
create trigger trg_worlds_create_invite_token
  after insert on public.worlds
  for each row execute function public.handle_world_created_invite_token();

-- 3. Privacy & Member Permission Guard Triggers
create or replace function public.handle_world_page_empty_public_privacy()
returns trigger language plpgsql as $$
begin
  if public.is_rich_text_empty(new.content) then
    new.is_private := true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_world_pages_enforce_empty_public_private on public.world_pages;
create trigger trg_world_pages_enforce_empty_public_private
  before insert or update of content, is_private on public.world_pages
  for each row execute function public.handle_world_page_empty_public_privacy();

create or replace function public.handle_world_page_permissions_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner_id uuid;
  v_trusted_ids uuid[];
begin
  select owner_id, coalesce(trusted_member_ids, '{}'::uuid[])
    into v_owner_id, v_trusted_ids
    from public.worlds where id = new.world_id;

  if tg_op = 'INSERT' and auth.uid() is not null and auth.uid() is distinct from v_owner_id then
    new.creator_id := auth.uid();
    new.editor_user_ids := array[auth.uid()];
    new.allow_all_members_edit := false;
    new.trusted_user_ids := v_trusted_ids;
    new.is_draft := false;
    new.tags := array_remove(coalesce(new.tags, '{}'::text[]), '__draft__');
    new.is_private := public.is_rich_text_empty(new.content);
  elsif tg_op = 'UPDATE' and auth.uid() is not null and auth.uid() is distinct from v_owner_id then
    new.world_id := old.world_id;
    new.creator_id := old.creator_id;
    new.trusted_user_ids := old.trusted_user_ids;
    new.editor_user_ids := old.editor_user_ids;
    new.allow_all_members_edit := old.allow_all_members_edit;
    new.is_draft := old.is_draft;
    new.tags := array_remove(coalesce(new.tags, '{}'::text[]), '__draft__');
    new.is_private := case when public.is_rich_text_empty(new.content) then true else old.is_private end;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_world_pages_permissions_guard on public.world_pages;
create trigger trg_world_pages_permissions_guard
  before insert or update on public.world_pages
  for each row execute function public.handle_world_page_permissions_guard();

-- 4. Rename Redirect & Deleted-Profile Cleanup Triggers
create or replace function public.handle_profile_username_redirect()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if lower(trim(coalesce(old.username, ''))) <> ''
     and lower(trim(coalesce(old.username, ''))) is distinct from lower(trim(coalesce(new.username, ''))) then
    insert into public.world_slug_redirects (old_username, old_world_slug, world_id, created_at)
    select lower(trim(old.username)), public.slugify(w.name), w.id, now()
    from public.worlds w where w.owner_id = new.id
    on conflict (old_username, old_world_slug, world_id)
    do update set created_at = excluded.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profile_username_redirect on public.profiles;
create trigger trg_profile_username_redirect
  after update of username on public.profiles
  for each row execute function public.handle_profile_username_redirect();

create or replace function public.handle_world_name_redirect()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner_username text;
begin
  if public.slugify(old.name) is distinct from public.slugify(new.name) then
    select lower(trim(p.username)) into v_owner_username
    from public.profiles p where p.id = new.owner_id;

    if v_owner_username is not null and v_owner_username <> '' then
      insert into public.world_slug_redirects (old_username, old_world_slug, world_id, created_at)
      values (v_owner_username, public.slugify(old.name), new.id, now())
      on conflict (old_username, old_world_slug, world_id)
      do update set created_at = excluded.created_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_world_name_redirect on public.worlds;
create trigger trg_world_name_redirect
  after update of name on public.worlds
  for each row execute function public.handle_world_name_redirect();

create or replace function public.handle_page_title_redirect()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.slugify(old.title) is distinct from public.slugify(new.title) then
    insert into public.page_slug_redirects (world_id, old_page_slug, page_id, created_at)
    values (new.world_id, public.slugify(old.title), new.id, now())
    on conflict (world_id, old_page_slug, page_id)
    do update set created_at = excluded.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_page_title_redirect on public.world_pages;
create trigger trg_page_title_redirect
  after update of title on public.world_pages
  for each row execute function public.handle_page_title_redirect();

create or replace function public.handle_profile_deleted_cleanup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.worlds
     set member_ids = array_remove(member_ids, old.id),
         trusted_member_ids = array_remove(trusted_member_ids, old.id)
   where old.id = any(member_ids) or old.id = any(trusted_member_ids);

  update public.world_pages
     set trusted_user_ids = array_remove(trusted_user_ids, old.id),
         editor_user_ids = array_remove(editor_user_ids, old.id)
   where old.id = any(trusted_user_ids) or old.id = any(editor_user_ids);

  update public.world_page_secrets
     set trusted_user_ids = array_remove(trusted_user_ids, old.id)
   where old.id = any(trusted_user_ids);

  return old;
end;
$$;

drop trigger if exists trg_profile_deleted_cleanup on public.profiles;
create trigger trg_profile_deleted_cleanup
  after delete on public.profiles
  for each row execute function public.handle_profile_deleted_cleanup();

-- 5. Category Summary RPC
create or replace function public.get_world_category_counts(p_world_id uuid)
returns table (category text, page_count bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(nullif(trim(category), ''), 'Uncategorized') as category,
    count(*)::bigint as page_count
  from public.world_pages
  where world_id = p_world_id
  group by coalesce(nullif(trim(category), ''), 'Uncategorized')
  order by
    case when lower(coalesce(nullif(trim(category), ''), 'Uncategorized')) = 'campaign' then 0 else 1 end,
    coalesce(nullif(trim(category), ''), 'Uncategorized') asc;
$$;

-- 6. Shareable Invite Link & Direct Invitation RPCs
drop function if exists public.get_world_invite_preview(text);
create or replace function public.get_world_invite_preview(p_token text)
returns table (
  world_id uuid, world_name text, world_slug text, tagline text, system text,
  is_public boolean, owner_id uuid, owner_username text, owner_display_name text,
  owner_avatar_url text, member_count bigint, is_already_member boolean
)
language plpgsql security definer set search_path = public as $$
begin
  return query
  select
    w.id, w.name, coalesce(w.slug, public.slugify(w.name)),
    coalesce(w.tagline, ''), coalesce(w.system, 'Custom System'), w.is_public, w.owner_id,
    coalesce(p.username, 'chronicler'), coalesce(p.display_name, p.username, 'Chronicler'),
    p.avatar_url, (1 + coalesce(cardinality(w.member_ids), 0))::bigint,
    (auth.uid() is not null and (auth.uid() = w.owner_id or auth.uid() = any(w.member_ids)))
  from public.world_invite_tokens t
  join public.worlds w on w.id = t.world_id
  left join public.profiles p on p.id = w.owner_id
  where t.invite_token = trim(p_token)
  limit 1;
end;
$$;

grant execute on function public.get_world_invite_preview(text) to anon, authenticated;

drop function if exists public.accept_world_invite(text);
create or replace function public.accept_world_invite(p_token text)
returns table (world_id uuid, world_name text, world_slug text, owner_username text)
language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_world public.worlds%rowtype;
  v_owner_username text;
begin
  if v_user_id is null then
    raise exception 'Authentication required to accept a world invite.';
  end if;

  select w.* into v_world
  from public.world_invite_tokens t
  join public.worlds w on w.id = t.world_id
  where t.invite_token = trim(p_token) limit 1;

  if not found then
    raise exception 'Invalid or expired invite link.';
  end if;

  if v_user_id <> v_world.owner_id and not (v_user_id = any(v_world.member_ids)) then
    update public.worlds
       set member_ids = array_append(coalesce(member_ids, '{}'::uuid[]), v_user_id)
     where id = v_world.id;
  end if;

  if exists (
    select 1 from public.world_member_invites i
    where i.world_id = v_world.id and i.invited_user_id = v_user_id and i.role = 'trusted'
  ) then
    if not (v_user_id = any(coalesce(v_world.trusted_member_ids, '{}'::uuid[]))) then
      update public.worlds
         set trusted_member_ids = array_append(coalesce(trusted_member_ids, '{}'::uuid[]), v_user_id)
       where id = v_world.id;
    end if;

    update public.world_pages
       set trusted_user_ids = array_append(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id)
     where world_pages.world_id = v_world.id and not (v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));

    update public.world_page_secrets
       set trusted_user_ids = array_append(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id)
     where world_page_secrets.world_id = v_world.id and not (v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));
  end if;

  delete from public.world_member_invites
   where world_member_invites.world_id = v_world.id and invited_user_id = v_user_id;

  select coalesce(p.username, 'chronicler') into v_owner_username
  from public.profiles p where p.id = v_world.owner_id;

  return query
  select v_world.id, v_world.name, coalesce(v_world.slug, public.slugify(v_world.name)), coalesce(v_owner_username, 'chronicler');
end;
$$;

grant execute on function public.accept_world_invite(text) to authenticated;

drop function if exists public.get_or_create_world_invite_token(uuid);
create or replace function public.get_or_create_world_invite_token(p_world_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_token text;
begin
  if not exists (select 1 from public.worlds w where w.id = p_world_id and w.owner_id = auth.uid()) then
    raise exception 'Only the world owner can view the invite link.';
  end if;

  select t.invite_token into v_token from public.world_invite_tokens t where t.world_id = p_world_id;

  if v_token is null or trim(v_token) = '' then
    v_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    insert into public.world_invite_tokens (world_id, invite_token, updated_at)
    values (p_world_id, v_token, now())
    on conflict (world_id) do update set invite_token = excluded.invite_token, updated_at = excluded.updated_at;
  end if;

  return v_token;
end;
$$;

grant execute on function public.get_or_create_world_invite_token(uuid) to authenticated;

drop function if exists public.regenerate_world_invite_token(uuid);
create or replace function public.regenerate_world_invite_token(p_world_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_new_token text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
begin
  if not exists (select 1 from public.worlds w where w.id = p_world_id and w.owner_id = auth.uid()) then
    raise exception 'Only the world owner can reset the invite link.';
  end if;

  insert into public.world_invite_tokens (world_id, invite_token, updated_at)
  values (p_world_id, v_new_token, now())
  on conflict (world_id) do update set invite_token = excluded.invite_token, updated_at = excluded.updated_at;

  return v_new_token;
end;
$$;

grant execute on function public.regenerate_world_invite_token(uuid) to authenticated;

drop function if exists public.get_my_world_invites();
create or replace function public.get_my_world_invites()
returns table (
  invite_id uuid, world_id uuid, world_name text, world_slug text, tagline text,
  system text, is_public boolean, role text, created_at timestamptz,
  owner_id uuid, owner_username text, owner_display_name text, owner_avatar_url text
)
language plpgsql security definer set search_path = public as $$
begin
  return query
  select
    i.id, w.id, w.name, coalesce(w.slug, public.slugify(w.name)),
    coalesce(w.tagline, ''), coalesce(w.system, 'Custom System'), w.is_public,
    i.role, i.created_at, w.owner_id,
    coalesce(p.username, 'chronicler'), coalesce(p.display_name, p.username, 'Chronicler'), p.avatar_url
  from public.world_member_invites i
  join public.worlds w on w.id = i.world_id
  left join public.profiles p on p.id = w.owner_id
  where i.invited_user_id = auth.uid()
    and not (auth.uid() = any(coalesce(w.member_ids, '{}'::uuid[])))
    and auth.uid() <> w.owner_id
  order by i.created_at desc;
end;
$$;

grant execute on function public.get_my_world_invites() to authenticated;

drop function if exists public.respond_to_world_invite(uuid, boolean);
create or replace function public.respond_to_world_invite(p_invite_id uuid, p_accept boolean)
returns table (world_id uuid, world_name text, world_slug text, owner_username text, role text)
language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_invite public.world_member_invites%rowtype;
  v_world public.worlds%rowtype;
  v_owner_username text;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_invite from public.world_member_invites i
  where i.id = p_invite_id and i.invited_user_id = v_user_id limit 1;

  if not found then
    raise exception 'Invitation not found or already resolved.';
  end if;

  if not p_accept then
    delete from public.world_member_invites where id = v_invite.id;
    return;
  end if;

  select * into v_world from public.worlds w where w.id = v_invite.world_id limit 1;
  if not found then
    delete from public.world_member_invites where id = v_invite.id;
    raise exception 'World no longer exists.';
  end if;

  if v_user_id <> v_world.owner_id then
    if not (v_user_id = any(coalesce(v_world.member_ids, '{}'::uuid[]))) then
      update public.worlds
         set member_ids = array_append(coalesce(member_ids, '{}'::uuid[]), v_user_id)
       where id = v_world.id;
    end if;

    if v_invite.role = 'trusted' then
      if not (v_user_id = any(coalesce(v_world.trusted_member_ids, '{}'::uuid[]))) then
        update public.worlds
           set trusted_member_ids = array_append(coalesce(trusted_member_ids, '{}'::uuid[]), v_user_id)
         where id = v_world.id;
      end if;

      update public.world_pages
         set trusted_user_ids = array_append(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id)
       where world_pages.world_id = v_world.id and not (v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));

      update public.world_page_secrets
         set trusted_user_ids = array_append(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id)
       where world_page_secrets.world_id = v_world.id and not (v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));
    end if;
  end if;

  delete from public.world_member_invites where id = v_invite.id;

  select coalesce(p.username, 'chronicler') into v_owner_username
  from public.profiles p where p.id = v_world.owner_id;

  return query
  select v_world.id, v_world.name, coalesce(v_world.slug, public.slugify(v_world.name)), coalesce(v_owner_username, 'chronicler'), v_invite.role;
end;
$$;

grant execute on function public.respond_to_world_invite(uuid, boolean) to authenticated;

-- 7. Atomic Member Role & Membership Management RPCs
drop function if exists public.set_world_member_role(uuid, uuid, text);
create or replace function public.set_world_member_role(p_world_id uuid, p_member_id uuid, p_role text)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare
  v_world public.worlds%rowtype;
  v_next_trusted uuid[];
begin
  if p_role not in ('member', 'trusted') then
    raise exception 'Invalid role: must be member or trusted.';
  end if;

  select * into v_world from public.worlds w
  where w.id = p_world_id and w.owner_id = auth.uid() for update;

  if not found then
    raise exception 'Only the world owner can change member roles.';
  end if;

  if p_role = 'trusted' then
    v_next_trusted := array_append(array_remove(coalesce(v_world.trusted_member_ids, '{}'::uuid[]), p_member_id), p_member_id);
  else
    v_next_trusted := array_remove(coalesce(v_world.trusted_member_ids, '{}'::uuid[]), p_member_id);
  end if;

  update public.worlds set trusted_member_ids = v_next_trusted where id = p_world_id;

  if p_role = 'trusted' then
    update public.world_pages
       set trusted_user_ids = array_append(array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id), p_member_id)
     where world_id = p_world_id and not (p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));

    update public.world_page_secrets
       set trusted_user_ids = array_append(array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id), p_member_id)
     where world_id = p_world_id and not (p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[])));
  else
    update public.world_pages
       set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id)
     where world_id = p_world_id and p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[]));

    update public.world_page_secrets
       set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id)
     where world_id = p_world_id and p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[]));
  end if;

  return v_next_trusted;
end;
$$;

grant execute on function public.set_world_member_role(uuid, uuid, text) to authenticated;

drop function if exists public.remove_world_member(uuid, uuid);
create or replace function public.remove_world_member(p_world_id uuid, p_member_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.worlds
     set member_ids = array_remove(coalesce(member_ids, '{}'::uuid[]), p_member_id),
         trusted_member_ids = array_remove(coalesce(trusted_member_ids, '{}'::uuid[]), p_member_id)
   where id = p_world_id and owner_id = auth.uid();

  if not found then
    raise exception 'Only the world owner can remove members.';
  end if;

  update public.world_pages
     set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id),
         editor_user_ids = array_remove(coalesce(editor_user_ids, '{}'::uuid[]), p_member_id)
   where world_id = p_world_id
     and (p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[])) or p_member_id = any(coalesce(editor_user_ids, '{}'::uuid[])));

  update public.world_page_secrets
     set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), p_member_id)
   where world_id = p_world_id and p_member_id = any(coalesce(trusted_user_ids, '{}'::uuid[]));

  return true;
end;
$$;

grant execute on function public.remove_world_member(uuid, uuid) to authenticated;

drop function if exists public.leave_world(uuid);
create or replace function public.leave_world(p_world_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  update public.worlds
     set member_ids = array_remove(coalesce(member_ids, '{}'::uuid[]), v_user_id),
         trusted_member_ids = array_remove(coalesce(trusted_member_ids, '{}'::uuid[]), v_user_id)
   where id = p_world_id and owner_id <> v_user_id;

  update public.world_pages
     set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id),
         editor_user_ids = array_remove(coalesce(editor_user_ids, '{}'::uuid[]), v_user_id)
   where world_id = p_world_id
     and (v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[])) or v_user_id = any(coalesce(editor_user_ids, '{}'::uuid[])));

  update public.world_page_secrets
     set trusted_user_ids = array_remove(coalesce(trusted_user_ids, '{}'::uuid[]), v_user_id)
   where world_id = p_world_id and v_user_id = any(coalesce(trusted_user_ids, '{}'::uuid[]));

  return true;
end;
$$;

grant execute on function public.leave_world(uuid) to authenticated;
