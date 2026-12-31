-- Médiathèque du Studio. Les fichiers vont dans le bucket existant `story-assets`,
-- sous le préfixe `media/`. Leurs métadonnées sont dans `media_assets`.

update storage.buckets set
  file_size_limit = 20971520,
  allowed_mime_types = array[
    'image/svg+xml', 'image/webp', 'image/avif', 'image/png', 'image/jpeg',
    'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/aac'
  ]
where id = 'story-assets';

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category text not null check (category in ('characters', 'expressions', 'poses', 'backgrounds', 'covers', 'clothing', 'accessories', 'sounds')),
  bucket text not null default 'story-assets' check (bucket = 'story-assets'),
  path text not null unique check (path ~ '^media/[a-z]+/[a-z0-9-]{8,64}\.(webp|avif|png|jpg|mp3|ogg|wav|webm|m4a|aac)$'),
  mime_type text not null check (mime_type in ('image/webp', 'image/avif', 'image/png', 'image/jpeg',
    'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/aac')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  width integer check (width > 0),
  height integer check (height > 0),
  duration_seconds numeric(8, 2) check (duration_seconds >= 0),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_assets_kind check ((category = 'sounds') = (mime_type like 'audio/%'))
);
create index media_assets_category_idx on public.media_assets (category, created_at desc);
create index media_assets_created_by_idx on public.media_assets (created_by);

revoke all on table public.media_assets from public, anon, authenticated;
grant select, insert, delete on table public.media_assets to authenticated;
-- Le chemin reste fixe : renommer un média ne casse aucun lien.
grant update (name, category) on table public.media_assets to authenticated;
grant select, insert, update, delete on table public.media_assets to service_role;
alter table public.media_assets enable row level security;

create policy "media_assets_admin_all" on public.media_assets
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Histoires (copie de travail ou version publiée) qui utilisent un fichier.
create function private.media_usage(p_path text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.title), '[]')
  from public.stories s
  where private.is_admin() and (
    p_path in (s.cover_asset, s.banner_asset, s.backdrop_asset)
    or exists (select 1 from public.characters c where c.story_id = s.id and strpos((c.appearance || c.visuals)::text, '"' || p_path || '"') > 0)
    or exists (select 1 from public.chapters ch where ch.story_id = s.id and strpos(ch.script::text, '"' || p_path || '"') > 0)
    or exists (select 1 from public.published_stories p where p.story_id = s.id
      and strpos(p.content::text || coalesce(p.narrative::text, ''), '"' || p_path || '"') > 0)
  );
$$;

create function public.admin_media_usage(p_path text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.assert_admin();
  return private.media_usage(p_path);
end;
$$;

create function private.guard_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if jsonb_array_length(private.media_usage(old.path)) > 0 then
      raise exception 'media_in_use' using errcode = '23503';
    end if;
    perform private.log_activity('deleted', 'media', old.id::text, old.name);
    return old;
  elsif tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.created_at := now();
    new.updated_at := now();
    perform private.log_activity('created', 'media', new.id::text, new.name);
  else
    new.updated_at := now();
    if new.name is distinct from old.name or new.category is distinct from old.category then
      perform private.log_activity('updated', 'media', new.id::text, new.name);
    end if;
  end if;
  return new;
end;
$$;
create trigger media_assets_guard before insert or update or delete on public.media_assets
  for each row execute function private.guard_media();

revoke all on function private.media_usage(text), private.guard_media() from public, anon, authenticated;
grant execute on function private.media_usage(text) to authenticated;
revoke all on function public.admin_media_usage(text) from public, anon;
grant execute on function public.admin_media_usage(text) to authenticated;

-- Seuls les administrateurs listent, envoient et suppriment des fichiers de la médiathèque.
-- Les fichiers embarqués hors de `media/` restent gérés par la clé secrète.
create policy "story_assets_admin_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'story-assets' and name like 'media/%' and (select private.is_admin()));

create policy "story_assets_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'story-assets' and name ~ '^media/[a-z]+/[a-z0-9-]{8,64}\.(webp|avif|png|jpg|mp3|ogg|wav|webm|m4a|aac)$'
    and (select private.is_admin()));

-- Un fichier ne peut être supprimé qu'une fois sa fiche retirée, donc s'il n'est plus utilisé.
create policy "story_assets_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'story-assets' and name like 'media/%' and (select private.is_admin())
    and not exists (select 1 from public.media_assets m where m.path = storage.objects.name));
