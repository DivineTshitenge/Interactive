-- Studio visuel : dressing partagé, vidéos, et publication des nouveaux réglages d'histoire.
-- Aucune donnée existante n'est modifiée. Les anciennes migrations restent inchangées.

-- Bibliothèque de vêtements et d'accessoires importés depuis le Studio.
-- `archived` retire un article des propositions sans effacer le fichier ni les tenues déjà enregistrées.
create table public.wardrobe_items (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  category text not null check (category in ('clothing', 'shoes', 'hair', 'accessory')),
  slot text not null check (slot in ('outfit', 'shoes', 'hair', 'head', 'neck', 'hand', 'top', 'bottom', 'dress', 'jacket', 'bag', 'glasses')),
  -- Calques alignés sur le gabarit 400 × 1000 : [{ depth, asset, x?, y?, width?, height? }].
  layers jsonb not null check (jsonb_typeof(layers) = 'array' and jsonb_array_length(layers) between 1 and 8),
  compatible_bodies text[] not null check (cardinality(compatible_bodies) between 1 and 20),
  archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wardrobe_items_active_idx on public.wardrobe_items (archived, category);

revoke all on table public.wardrobe_items from public, anon, authenticated;
grant select on table public.wardrobe_items to anon, authenticated;
grant insert, update on table public.wardrobe_items to authenticated;
grant select, insert, update, delete on table public.wardrobe_items to service_role;
alter table public.wardrobe_items enable row level security;

-- Lecture publique, y compris des articles archivés : une tenue déjà enregistrée doit encore s'afficher.
-- Le Studio et le dressing masquent les articles archivés dans les nouvelles propositions.
create policy "wardrobe_items_public_select" on public.wardrobe_items
  for select to anon, authenticated
  using (true);

create policy "wardrobe_items_admin_insert" on public.wardrobe_items
  for insert to authenticated
  with check ((select private.is_admin()));

create policy "wardrobe_items_admin_update" on public.wardrobe_items
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create function private.touch_wardrobe_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
    perform private.log_activity('created', 'wardrobe', new.id, new.name);
  elsif new.archived and not old.archived then
    perform private.log_activity('archived', 'wardrobe', new.id, new.name);
  elsif not new.archived and old.archived then
    perform private.log_activity('restored', 'wardrobe', new.id, new.name);
  else
    perform private.log_activity('updated', 'wardrobe', new.id, new.name);
  end if;
  return new;
end;
$$;
create trigger wardrobe_items_touch before insert or update on public.wardrobe_items
  for each row execute function private.touch_wardrobe_item();
revoke all on function private.touch_wardrobe_item() from public, anon, authenticated;

-- Le journal accepte aussi les articles du dressing.
alter table public.admin_activity drop constraint admin_activity_entity_type_check;
alter table public.admin_activity add constraint admin_activity_entity_type_check
  check (entity_type in ('story', 'category', 'media', 'wardrobe'));

-- Vidéos courtes et nouvelles catégories de médias. Les fichiers restent dans story-assets.
update storage.buckets set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'image/svg+xml', 'image/webp', 'image/avif', 'image/png', 'image/jpeg',
    'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/aac',
    'video/mp4', 'video/webm'
  ]
where id = 'story-assets';

alter table public.media_assets drop constraint media_assets_category_check;
alter table public.media_assets add constraint media_assets_category_check
  check (category in (
    'characters', 'expressions', 'poses', 'backgrounds', 'covers', 'clothing', 'accessories',
    'sounds', 'music', 'ambience', 'sfx', 'videos', 'places'
  ));

alter table public.media_assets drop constraint media_assets_path_check;
alter table public.media_assets add constraint media_assets_path_check
  check (path ~ '^media/[a-z]+/[a-z0-9-]{8,64}\.(webp|avif|png|jpg|mp3|ogg|wav|webm|m4a|aac|mp4)$');

alter table public.media_assets drop constraint media_assets_mime_type_check;
alter table public.media_assets add constraint media_assets_mime_type_check
  check (mime_type in (
    'image/webp', 'image/avif', 'image/png', 'image/jpeg',
    'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/aac',
    'video/mp4', 'video/webm'
  ));

alter table public.media_assets drop constraint media_assets_kind;
alter table public.media_assets add constraint media_assets_kind check (
  (category in ('sounds', 'music', 'ambience', 'sfx') and mime_type like 'audio/%')
  or (category = 'videos' and mime_type like 'video/%')
  or (category not in ('sounds', 'music', 'ambience', 'sfx', 'videos') and mime_type like 'image/%')
);

alter table public.media_assets drop constraint media_assets_size_bytes_check;
alter table public.media_assets add constraint media_assets_size_bytes_check
  check (size_bytes > 0 and size_bytes <= 52428800);

-- Un média utilisé par un article du dressing ne peut pas être supprimé.
create or replace function private.media_usage(p_path text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'title', u.title) order by u.title), '[]')
  from (
    select s.id, s.title
    from public.stories s
    where private.is_admin() and (
      p_path in (s.cover_asset, s.banner_asset, s.backdrop_asset)
      or exists (select 1 from public.characters c where c.story_id = s.id and strpos((c.appearance || c.visuals)::text, '"' || p_path || '"') > 0)
      or exists (select 1 from public.chapters ch where ch.story_id = s.id and strpos(ch.script::text, '"' || p_path || '"') > 0)
      or exists (select 1 from public.published_stories p where p.story_id = s.id
        and strpos(p.content::text || coalesce(p.narrative::text, ''), '"' || p_path || '"') > 0)
    )
    union
    select w.id, w.name
    from public.wardrobe_items w
    where private.is_admin() and strpos(w.layers::text, '"' || p_path || '"') > 0
  ) u;
$$;

-- Les chemins de stockage acceptent désormais les vidéos.
drop policy if exists "story_assets_admin_insert" on storage.objects;
create policy "story_assets_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'story-assets' and name ~ '^media/[a-z]+/[a-z0-9-]{8,64}\.(webp|avif|png|jpg|mp3|ogg|wav|webm|m4a|aac|mp4)$'
    and (select private.is_admin()));

-- La publication transmet les réglages de personnalisation du joueur.
create or replace function private.publish_story(p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.stories;
  v_summary jsonb;
  v_content jsonb;
  v_scripts jsonb;
  v_narrative jsonb;
  v_banner text;
  v_date timestamptz;
begin
  perform private.assert_admin();
  select * into s from public.stories where id = p_id for update;
  if not found then raise exception 'story_not_found' using errcode = 'P0002'; end if;

  select coalesce(jsonb_agg(ch.script order by ch.position), '[]') into v_scripts
  from public.chapters ch where ch.story_id = p_id and ch.is_available;

  if btrim(s.synopsis) = '' or btrim(s.city) = '' or s.cover_asset = ''
     or not exists (select 1 from public.story_categories sc where sc.story_id = p_id)
     or (s.release_status <> 'upcoming' and jsonb_array_length(v_scripts) = 0) then
    raise exception 'story_incomplete' using errcode = '23514';
  end if;

  v_banner := coalesce(nullif(s.banner_asset, ''), s.cover_asset);
  v_date := coalesce(s.published_at, now());
  v_summary := jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'tagline', s.tagline,
    'categoryIds', (select jsonb_agg(sc.category_id order by sc.position) from public.story_categories sc where sc.story_id = p_id),
    'location', jsonb_strip_nulls(jsonb_build_object('city', s.city, 'district', nullif(s.district, ''))),
    'status', s.release_status, 'coverAsset', s.cover_asset, 'bannerAsset', v_banner, 'accentColor', s.accent_color,
    'chapterCount', (select count(*) from public.chapters ch where ch.story_id = p_id),
    'publishedAt', to_char(v_date at time zone 'utc', 'YYYY-MM-DD'),
    'isFeatured', s.is_featured, 'isRecommended', s.is_recommended, 'isDemo', s.is_demo
  ) || jsonb_strip_nulls(jsonb_build_object('estimatedMinutes', s.estimated_minutes));

  v_content := v_summary || jsonb_build_object(
    'backdropAsset', coalesce(nullif(s.backdrop_asset, ''), v_banner),
    'synopsis', s.synopsis, 'tags', to_jsonb(s.tags),
    'metadata', s.metadata - 'internalNotes',
    'characters', coalesce((select jsonb_agg(c.visuals || jsonb_build_object(
        'id', c.id, 'name', c.name, 'role', c.role, 'bio', c.bio, 'isPlayable', c.is_playable, 'appearance', c.appearance)
        || jsonb_strip_nulls(jsonb_build_object('age', c.age, 'personality', nullif(c.personality, '')))
        order by c.position)
      from public.characters c where c.story_id = p_id), '[]'),
    'chapters', coalesce((select jsonb_agg(jsonb_build_object(
        'id', ch.id, 'number', ch.position, 'title', ch.title, 'summary', ch.summary,
        'durationMinutes', ch.duration_minutes, 'isAvailable', ch.is_available) order by ch.position)
      from public.chapters ch where ch.story_id = p_id), '[]')
  );

  if jsonb_array_length(v_scripts) > 0 then
    v_narrative := jsonb_build_object(
      'storyId', s.id, 'schemaVersion', 2,
      'stats', coalesce(s.rules -> 'stats', '[]'),
      'relationshipStats', coalesce(s.rules -> 'relationshipStats', '[]'),
      'initialRelationships', coalesce(s.rules -> 'initialRelationships', '{}'),
      'endings', coalesce(s.rules -> 'endings', '[]'),
      'chapters', v_scripts)
      || jsonb_strip_nulls(jsonb_build_object('playerSetup', s.rules -> 'playerSetup'));
  end if;

  insert into public.published_stories (story_id, slug, summary, content, narrative, revision, published_at, updated_at)
  values (s.id, s.slug, v_summary, v_content, v_narrative, s.revision, v_date, now())
  on conflict (story_id) do update set slug = excluded.slug, summary = excluded.summary, content = excluded.content,
    narrative = excluded.narrative, revision = excluded.revision, updated_at = now();

  update public.stories set editorial_status = 'published', published_revision = s.revision, published_at = v_date,
    updated_by = (select auth.uid()), updated_at = now()
  where id = p_id;
end;
$$;
