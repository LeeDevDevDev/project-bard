-- ============================================================================
-- BARD DATABASE SETUP — PART 4: SUPABASE STORAGE BUCKET & MEDIA RLS
-- Creates the public `world-media` bucket with per-user folder isolation.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('world-media', 'world-media', true)
on conflict (id) do update set public = true;

drop policy if exists "Anyone can view world media images" on storage.objects;
create policy "Anyone can view world media images"
  on storage.objects for select
  using (bucket_id = 'world-media');

drop policy if exists "Authenticated users can upload world media" on storage.objects;
create policy "Authenticated users can upload world media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'world-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update or delete their own uploaded media" on storage.objects;
create policy "Users can update or delete their own uploaded media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'world-media'
    and (auth.uid() = owner or (storage.foldername(name))[1] = auth.uid()::text)
  );
