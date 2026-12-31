-- Contenu géré par le Studio.
-- `stories`, `characters` et `chapters` forment la copie de travail, invisible des joueurs.
-- `published_stories` contient la version figée au moment de la publication.

-- Journal d'activité, alimenté uniquement par la base.
create table public.admin_activity (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default '',
  action text not null,
  entity_type text not null check (entity_type in ('story', 'category', 'media')),
  entity_id text not null,
  entity_label text not null default '',
  created_at timestamptz not null default now()
);
create index admin_activity_created_idx on public.admin_activity (created_at desc);
create index admin_activity_actor_idx on public.admin_activity (actor_id);

create function private.log_activity(p_action text, p_type text, p_id text, p_label text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_last bigint;
begin
  if v_actor is null then return; end if;
  if not private.is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  -- L'enregistrement automatique ne produit qu'une entrée par séance de travail.
  if p_action = 'updated' then
    select a.id into v_last from public.admin_activity a
    where a.entity_type = p_type and a.entity_id = p_id
    order by a.created_at desc, a.id desc limit 1;
    update public.admin_activity a set created_at = now(), entity_label = left(coalesce(p_label, ''), 200)
    where a.id = v_last and a.actor_id = v_actor and a.action = 'updated' and a.created_at > now() - interval '15 minutes';
    if found then return; end if;
  end if;
  insert into public.admin_activity (actor_id, actor_name, action, entity_type, entity_id, entity_label)
  values (v_actor, coalesce((select p.display_name from public.profiles p where p.id = v_actor), ''), p_action, p_type, p_id, left(coalesce(p_label, ''), 200));
end;
$$;

-- Catégories (genres).
create table public.categories (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  label text not null check (char_length(btrim(label)) between 1 and 40),
  position integer not null default 100,
  created_at timestamptz not null default now()
);

-- Catégories déjà présentes dans l'application.
insert into public.categories (id, slug, label, position) values
  ('romance', 'romance', 'Romance', 1),
  ('drame', 'drame', 'Drame', 2),
  ('mystere', 'mystere', 'Mystère', 3),
  ('aventure', 'aventure', 'Aventure', 4),
  ('fantastique', 'fantastique', 'Fantastique', 5),
  ('comedie', 'comedie', 'Comédie', 6);

create table public.stories (
  -- Même format que story_progress.story_id.
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  tagline text not null default '' check (char_length(tagline) <= 240),
  synopsis text not null default '' check (char_length(synopsis) <= 5000),
  city text not null default '' check (char_length(city) <= 80),
  district text not null default '' check (char_length(district) <= 80),
  editorial_status text not null default 'draft' check (editorial_status in ('draft', 'in_review', 'published')),
  release_status text not null default 'ongoing' check (release_status in ('ongoing', 'completed', 'upcoming')),
  cover_asset text not null default '' check (char_length(cover_asset) <= 300),
  banner_asset text not null default '' check (char_length(banner_asset) <= 300),
  backdrop_asset text not null default '' check (char_length(backdrop_asset) <= 300),
  accent_color text not null default '#f7a54a' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  estimated_minutes integer check (estimated_minutes between 1 and 10000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  is_featured boolean not null default false,
  is_recommended boolean not null default false,
  is_demo boolean not null default false,
  -- Métadonnées libres (auteur, public visé, notes internes…).
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  -- Statistiques, relations, variables et fins au format du moteur narratif.
  rules jsonb not null default '{}' check (jsonb_typeof(rules) = 'object'),
  revision integer not null default 1 check (revision >= 1),
  published_revision integer,
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stories_payload_size check (octet_length(rules::text) + octet_length(metadata::text) <= 500000)
);
create index stories_created_by_idx on public.stories (created_by);
create index stories_updated_by_idx on public.stories (updated_by);

create table public.story_categories (
  story_id text not null references public.stories (id) on delete cascade,
  category_id text not null references public.categories (id) on delete restrict,
  position integer not null default 0,
  primary key (story_id, category_id)
);
create index story_categories_category_idx on public.story_categories (category_id);

create table public.characters (
  story_id text not null references public.stories (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  position integer not null default 0,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  age integer check (age between 0 and 10000),
  role text not null default '' check (char_length(role) <= 120),
  bio text not null default '' check (char_length(bio) <= 3000),
  personality text not null default '' check (char_length(personality) <= 3000),
  is_playable boolean not null default false,
  -- Tenue au format du dressing : { bodyId, outfit, customLayers? }.
  appearance jsonb not null default '{"bodyId":"","outfit":{}}' check (jsonb_typeof(appearance) = 'object'),
  -- Portrait, expressions et poses.
  visuals jsonb not null default '{}' check (jsonb_typeof(visuals) = 'object'),
  primary key (story_id, id)
);

create table public.chapters (
  story_id text not null references public.stories (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  position integer not null check (position >= 1),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  summary text not null default '' check (char_length(summary) <= 600),
  duration_minutes integer not null default 10 check (duration_minutes between 1 and 1000),
  is_available boolean not null default false,
  -- Graphe des scènes au format ChapterScript du moteur narratif.
  script jsonb check (script is null or coalesce(
    jsonb_typeof(script) = 'object' and script ->> 'chapterId' = id and script ->> 'storyId' = story_id
    and jsonb_typeof(script -> 'scenes') = 'object' and jsonb_typeof(script -> 'startSceneId') = 'string', false)),
  primary key (story_id, id),
  constraint chapters_available_script check (not is_available or script is not null),
  constraint chapters_script_size check (coalesce(octet_length(script::text), 0) <= 2000000)
);

create table public.published_stories (
  story_id text primary key references public.stories (id) on delete cascade,
  slug text not null unique,
  summary jsonb not null,
  content jsonb not null,
  narrative jsonb,
  revision integer not null,
  published_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- Histoires embarquées dans l'application et reprises par le Studio.
-- La ligne survit à la suppression pour que l'ancienne copie ne réapparaisse pas.
create table public.catalog_overrides (
  story_id text primary key,
  slug text not null unique,
  created_at timestamptz not null default now()
);

-- Droits et RLS.
do $$
declare t text;
begin
  foreach t in array array['admin_activity', 'categories', 'stories', 'story_categories', 'characters', 'chapters', 'published_stories', 'catalog_overrides'] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['categories', 'stories', 'story_categories', 'characters', 'chapters'] loop
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t || '_admin_all', t);
  end loop;
end $$;

grant select on table public.admin_activity to authenticated;
create policy "admin_activity_admin_select" on public.admin_activity
  for select to authenticated using ((select private.is_admin()));

grant select on table public.categories to anon;
create policy "categories_public_select" on public.categories
  for select to anon, authenticated using (true);

-- La publication passe exclusivement par les fonctions dédiées.
grant select on table public.published_stories, public.catalog_overrides to anon, authenticated;
create policy "published_stories_public_select" on public.published_stories
  for select to anon, authenticated using (true);
create policy "catalog_overrides_public_select" on public.catalog_overrides
  for select to anon, authenticated using (true);

-- Le statut éditorial et les champs de publication ne changent que par les fonctions de publication.
create function private.guard_story()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.editorial_status := 'draft';
    new.revision := 1;
    new.published_revision := null;
    new.published_at := null;
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    if new.id <> old.id then raise exception 'immutable_key' using errcode = '42501'; end if;
    new.editorial_status := old.editorial_status;
    new.published_revision := old.published_revision;
    new.published_at := old.published_at;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.revision := old.revision + 1;
    if old.published_at is not null and new.slug <> old.slug then
      raise exception 'slug_locked' using errcode = '23514';
    end if;
  end if;
  new.updated_by := (select auth.uid());
  new.updated_at := now();
  return new;
end;
$$;
create trigger stories_guard before insert or update on public.stories
  for each row execute function private.guard_story();

create function private.log_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'categories' then
    if tg_op = 'DELETE' then perform private.log_activity('deleted', 'category', old.id, old.label);
    else perform private.log_activity(case tg_op when 'INSERT' then 'created' else 'updated' end, 'category', new.id, new.label);
    end if;
  elsif tg_op = 'DELETE' then perform private.log_activity('deleted', 'story', old.id, old.title);
  elsif tg_op = 'INSERT' then perform private.log_activity('created', 'story', new.id, new.title);
  elsif new.revision <> old.revision then perform private.log_activity('updated', 'story', new.id, new.title);
  end if;
  return null;
end;
$$;
create trigger stories_log after insert or update or delete on public.stories
  for each row execute function private.log_content();
create trigger categories_log after insert or update or delete on public.categories
  for each row execute function private.log_content();

-- Document de travail complet d'une histoire.
create function private.story_document(p_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'tagline', s.tagline, 'synopsis', s.synopsis,
    'city', s.city, 'district', s.district, 'editorialStatus', s.editorial_status, 'releaseStatus', s.release_status,
    'coverAsset', s.cover_asset, 'bannerAsset', s.banner_asset, 'backdropAsset', s.backdrop_asset,
    'accentColor', s.accent_color, 'estimatedMinutes', s.estimated_minutes, 'tags', to_jsonb(s.tags),
    'isFeatured', s.is_featured, 'isRecommended', s.is_recommended, 'isDemo', s.is_demo,
    'metadata', s.metadata, 'rules', s.rules, 'revision', s.revision, 'publishedRevision', s.published_revision,
    'publishedAt', s.published_at, 'updatedAt', s.updated_at,
    'categoryIds', coalesce((select jsonb_agg(sc.category_id order by sc.position) from public.story_categories sc where sc.story_id = s.id), '[]'),
    'characters', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'age', c.age, 'role', c.role, 'bio', c.bio, 'personality', c.personality,
        'isPlayable', c.is_playable, 'appearance', c.appearance, 'visuals', c.visuals) order by c.position)
      from public.characters c where c.story_id = s.id), '[]'),
    'chapters', coalesce((select jsonb_agg(jsonb_build_object(
        'id', ch.id, 'title', ch.title, 'summary', ch.summary, 'durationMinutes', ch.duration_minutes,
        'isAvailable', ch.is_available, 'script', ch.script) order by ch.position)
      from public.chapters ch where ch.story_id = s.id), '[]')
  )
  from public.stories s where s.id = p_id;
$$;

create function public.admin_get_story(p_id text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.assert_admin();
  return private.story_document(p_id);
end;
$$;

-- Crée (révision 0) ou remplace la copie de travail en une transaction.
create function public.admin_save_story(p_story jsonb, p_expected_revision integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id text := p_story ->> 'id';
  v_current integer;
  v_row public.stories;
  v_tags text[];
begin
  perform private.assert_admin();
  if jsonb_typeof(p_story) is distinct from 'object' or p_expected_revision is null
     or jsonb_typeof(p_story -> 'characters') is distinct from 'array'
     or jsonb_typeof(p_story -> 'chapters') is distinct from 'array'
     or jsonb_typeof(p_story -> 'categoryIds') is distinct from 'array' then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_story -> 'characters') > 100 or jsonb_array_length(p_story -> 'chapters') > 200 then
    raise exception 'too_many_items' using errcode = '54000';
  end if;
  v_tags := array(select jsonb_array_elements_text(coalesce(p_story -> 'tags', '[]')));

  select revision into v_current from public.stories where id = v_id for update;
  if coalesce(v_current, 0) <> p_expected_revision then
    return jsonb_build_object('status', 'conflict', 'revision', v_current);
  end if;

  if v_current is null then
    insert into public.stories (id, slug, title, tagline, synopsis, city, district, release_status, cover_asset, banner_asset,
      backdrop_asset, accent_color, estimated_minutes, tags, is_featured, is_recommended, is_demo, metadata, rules)
    values (v_id, p_story ->> 'slug', p_story ->> 'title', coalesce(p_story ->> 'tagline', ''), coalesce(p_story ->> 'synopsis', ''),
      coalesce(p_story ->> 'city', ''), coalesce(p_story ->> 'district', ''), coalesce(p_story ->> 'releaseStatus', 'ongoing'),
      coalesce(p_story ->> 'coverAsset', ''), coalesce(p_story ->> 'bannerAsset', ''), coalesce(p_story ->> 'backdropAsset', ''),
      coalesce(p_story ->> 'accentColor', '#f7a54a'), (p_story ->> 'estimatedMinutes')::integer, v_tags,
      coalesce((p_story ->> 'isFeatured')::boolean, false), coalesce((p_story ->> 'isRecommended')::boolean, false),
      coalesce((p_story ->> 'isDemo')::boolean, false), coalesce(p_story -> 'metadata', '{}'), coalesce(p_story -> 'rules', '{}'))
    returning * into v_row;
  else
    update public.stories set
      slug = p_story ->> 'slug', title = p_story ->> 'title', tagline = coalesce(p_story ->> 'tagline', ''),
      synopsis = coalesce(p_story ->> 'synopsis', ''), city = coalesce(p_story ->> 'city', ''), district = coalesce(p_story ->> 'district', ''),
      release_status = coalesce(p_story ->> 'releaseStatus', 'ongoing'), cover_asset = coalesce(p_story ->> 'coverAsset', ''),
      banner_asset = coalesce(p_story ->> 'bannerAsset', ''), backdrop_asset = coalesce(p_story ->> 'backdropAsset', ''),
      accent_color = coalesce(p_story ->> 'accentColor', '#f7a54a'), estimated_minutes = (p_story ->> 'estimatedMinutes')::integer,
      tags = v_tags, is_featured = coalesce((p_story ->> 'isFeatured')::boolean, false),
      is_recommended = coalesce((p_story ->> 'isRecommended')::boolean, false), is_demo = coalesce((p_story ->> 'isDemo')::boolean, false),
      metadata = coalesce(p_story -> 'metadata', '{}'), rules = coalesce(p_story -> 'rules', '{}')
    where id = v_id
    returning * into v_row;
  end if;

  delete from public.story_categories where story_id = v_id;
  insert into public.story_categories (story_id, category_id, position)
  select v_id, c, i from jsonb_array_elements_text(p_story -> 'categoryIds') with ordinality as t(c, i);

  delete from public.characters where story_id = v_id;
  insert into public.characters (story_id, id, position, name, age, role, bio, personality, is_playable, appearance, visuals)
  select v_id, c ->> 'id', i, c ->> 'name', (c ->> 'age')::integer, coalesce(c ->> 'role', ''), coalesce(c ->> 'bio', ''),
    coalesce(c ->> 'personality', ''), coalesce((c ->> 'isPlayable')::boolean, false),
    coalesce(c -> 'appearance', '{"bodyId":"","outfit":{}}'), coalesce(c -> 'visuals', '{}')
  from jsonb_array_elements(p_story -> 'characters') with ordinality as t(c, i);

  delete from public.chapters where story_id = v_id;
  insert into public.chapters (story_id, id, position, title, summary, duration_minutes, is_available, script)
  select v_id, c ->> 'id', i, c ->> 'title', coalesce(c ->> 'summary', ''), coalesce((c ->> 'durationMinutes')::integer, 10),
    coalesce((c ->> 'isAvailable')::boolean, false), nullif(c -> 'script', 'null'::jsonb)
  from jsonb_array_elements(p_story -> 'chapters') with ordinality as t(c, i);

  return jsonb_build_object('status', 'saved', 'revision', v_row.revision, 'updatedAt', v_row.updated_at);
end;
$$;

-- Fige la copie de travail dans le format attendu par l'application.
create function private.publish_story(p_id text)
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

  -- Les notes internes ne sont jamais publiées.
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
      'chapters', v_scripts);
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

create function public.admin_set_story_status(p_id text, p_status text, p_expected_revision integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.assert_admin();
  s public.stories;
begin
  if p_status is null or p_status not in ('draft', 'in_review', 'published') then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  select * into s from public.stories where id = p_id for update;
  if not found then raise exception 'story_not_found' using errcode = 'P0002'; end if;
  if s.revision is distinct from p_expected_revision then
    return jsonb_build_object('status', 'conflict', 'revision', s.revision);
  end if;

  if p_status = 'published' then
    perform private.publish_story(p_id);
    perform private.log_activity(case when s.editorial_status = 'published' then 'republished' else 'published' end, 'story', s.id, s.title);
  else
    delete from public.published_stories where story_id = p_id;
    update public.stories set editorial_status = p_status, published_revision = null, updated_by = v_admin, updated_at = now() where id = p_id;
    perform private.log_activity(case when s.editorial_status = 'published' then 'unpublished' else p_status end, 'story', s.id, s.title);
  end if;
  return jsonb_build_object('status', 'saved', 'story', private.story_document(p_id));
end;
$$;

-- Reprend une histoire embarquée en conservant ses identifiants et sa date de publication.
create function public.admin_import_story(p_story jsonb, p_published_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.assert_admin();
  v_id text := p_story ->> 'id';
begin
  if exists (select 1 from public.stories where id = v_id) or exists (select 1 from public.catalog_overrides where story_id = v_id) then
    return jsonb_build_object('status', 'exists');
  end if;
  perform public.admin_save_story(p_story, 0);
  update public.stories set created_by = v_admin, updated_by = v_admin, published_at = coalesce(p_published_at, now()) where id = v_id;
  insert into public.catalog_overrides (story_id, slug) values (v_id, p_story ->> 'slug');
  perform private.publish_story(v_id);
  perform private.log_activity('imported', 'story', v_id, p_story ->> 'title');
  return jsonb_build_object('status', 'saved');
end;
$$;

-- Les progressions des joueurs ne sont pas supprimées avec l'histoire.
create function public.admin_delete_story(p_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.assert_admin();
  delete from public.stories where id = p_id;
  return found;
end;
$$;

create function public.admin_list_stories()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'stories', coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'slug', s.slug, 'title', s.title, 'tagline', s.tagline, 'coverAsset', s.cover_asset,
      'editorialStatus', s.editorial_status, 'releaseStatus', s.release_status, 'revision', s.revision,
      'publishedRevision', s.published_revision, 'updatedAt', s.updated_at, 'city', s.city,
      'categoryIds', coalesce((select jsonb_agg(sc.category_id order by sc.position) from public.story_categories sc where sc.story_id = s.id), '[]'),
      'chapterCount', (select count(*) from public.chapters ch where ch.story_id = s.id),
      'characters', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'role', c.role, 'age', c.age,
          'isPlayable', c.is_playable, 'appearance', c.appearance, 'visuals', c.visuals) order by c.position)
        from public.characters c where c.story_id = s.id), '[]')
    ) order by s.updated_at desc) from public.stories s), '[]'),
    'overrides', coalesce((select jsonb_agg(jsonb_build_object('id', o.story_id, 'slug', o.slug)) from public.catalog_overrides o), '[]')
  );
end;
$$;

-- Totaux uniquement : aucune donnée individuelle de joueur n'est exposée.
create function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'stories', (select count(*) from public.stories),
    'chapters', (select count(*) from public.chapters),
    'characters', (select count(*) from public.characters),
    'players', (select count(*) from public.profiles),
    'guestPlayers', (select count(*) from auth.users u where u.is_anonymous),
    'activePlayers', (select count(distinct p.player_id) from public.story_progress p where p.saved_at > now() - interval '7 days'),
    'byStatus', jsonb_build_object(
      'draft', (select count(*) from public.stories where editorial_status = 'draft'),
      'in_review', (select count(*) from public.stories where editorial_status = 'in_review'),
      'published', (select count(*) from public.stories where editorial_status = 'published')),
    'upcoming', (select count(*) from public.stories where release_status = 'upcoming'),
    'playersByStory', coalesce((select jsonb_object_agg(t.story_id, t.n) from (select story_id, count(*) n from public.story_progress group by story_id) t), '{}'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc, a.id desc)
      from (select * from public.admin_activity order by created_at desc, id desc limit 15) a), '[]')
  );
end;
$$;

-- Lecture publique.
create function public.get_catalog()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'label', c.label) order by c.position, c.label) from public.categories c), '[]'),
    'stories', coalesce((select jsonb_agg(p.summary order by p.published_at desc) from public.published_stories p), '[]'),
    'overrides', coalesce((select jsonb_agg(o.story_id) from public.catalog_overrides o), '[]')
  );
$$;

create function public.get_published_story(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'story', p.content, 'narrative', p.narrative,
    'overridden', exists (select 1 from public.catalog_overrides o where o.slug = p_slug),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'label', c.label)) from public.categories c), '[]'))
  from (select 1) one left join public.published_stories p on p.slug = p_slug;
$$;

revoke all on function private.log_activity(text, text, text, text), private.guard_story(), private.log_content(),
  private.story_document(text), private.publish_story(text) from public, anon, authenticated;
grant execute on function private.story_document(text) to authenticated;

revoke all on function public.admin_get_story(text), public.admin_save_story(jsonb, integer),
  public.admin_set_story_status(text, text, integer), public.admin_import_story(jsonb, timestamptz),
  public.admin_delete_story(text), public.admin_list_stories(), public.admin_dashboard() from public, anon;
grant execute on function public.admin_get_story(text), public.admin_save_story(jsonb, integer),
  public.admin_set_story_status(text, text, integer), public.admin_import_story(jsonb, timestamptz),
  public.admin_delete_story(text), public.admin_list_stories(), public.admin_dashboard() to authenticated;

revoke all on function public.get_catalog(), public.get_published_story(text) from public;
grant execute on function public.get_catalog(), public.get_published_story(text) to anon, authenticated;
