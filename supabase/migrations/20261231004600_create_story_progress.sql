-- Progression d'un joueur, une ligne par histoire.
-- Les histoires restent décrites dans l'application : `story_id` est leur identifiant texte.

create table public.story_progress (
  player_id uuid not null references public.profiles (id) on delete cascade,
  story_id text not null,
  format_version integer not null default 1,
  -- Verrou optimiste : chaque écriture doit fournir exactement la révision suivante.
  revision integer not null default 1,
  -- Identifiant de la dernière écriture, pour rejouer sans risque une requête dont la réponse s'est perdue.
  write_id uuid,
  current_chapter_id text,
  current_scene_id text,
  completed_chapter_ids text[] not null default '{}',
  endings_reached text[] not null default '{}',
  -- Copies dérivées de `checkpoint` par la base.
  choices jsonb not null default '[]',
  relationships jsonb not null default '{}',
  stats jsonb not null default '{}',
  unlocked_scenes text[] not null default '{}',
  checkpoint jsonb,
  chapter_entries jsonb not null default '{}',
  -- Date de l'action du joueur (horloge de l'appareil, plafonnée à l'heure du serveur).
  updated_at timestamptz not null default now(),
  -- Date d'enregistrement, toujours fixée par le serveur.
  saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (player_id, story_id),
  constraint story_progress_story_id_format check (story_id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  constraint story_progress_format_version check (format_version between 1 and 100),
  constraint story_progress_revision_positive check (revision >= 1),
  constraint story_progress_ids_length check (
    coalesce(char_length(current_chapter_id), 0) <= 128 and coalesce(char_length(current_scene_id), 0) <= 128
  ),
  constraint story_progress_lists_size check (
    cardinality(completed_chapter_ids) <= 500 and cardinality(endings_reached) <= 500
    and array_position(completed_chapter_ids, null) is null and array_position(endings_reached, null) is null
  ),
  constraint story_progress_entries_object check (jsonb_typeof(chapter_entries) = 'object'),
  constraint story_progress_checkpoint_shape check (
    checkpoint is null or coalesce(
      jsonb_typeof(checkpoint) = 'object'
      and checkpoint ->> 'storyId' = story_id
      and jsonb_typeof(checkpoint -> 'chapterId') = 'string'
      and jsonb_typeof(checkpoint -> 'sceneId') = 'string'
      and checkpoint ->> 'status' in ('playing', 'chapter_end', 'story_end')
      and jsonb_typeof(checkpoint -> 'history') = 'array'
      and jsonb_typeof(checkpoint -> 'relationships') = 'object'
      and jsonb_typeof(checkpoint -> 'stats') = 'object'
      and jsonb_typeof(checkpoint -> 'flags') = 'object'
      and jsonb_typeof(checkpoint -> 'unlockedScenes') = 'array'
      and jsonb_typeof(checkpoint -> 'visitedScenes') = 'array'
      and jsonb_typeof(checkpoint -> 'closedPaths') = 'array',
      false)
  ),
  constraint story_progress_payload_size check (
    coalesce(octet_length(checkpoint::text), 0) + octet_length(chapter_entries::text) <= 1000000
  )
);

comment on table public.story_progress is 'Progression d''un joueur dans une histoire. Écrite par le client : ne doit pas servir à attribuer des récompenses sans validation serveur.';

-- Copies des progressions remplacées volontairement (migration ou résolution de conflit).
create table public.story_progress_backups (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.profiles (id) on delete cascade,
  story_id text not null,
  revision integer not null,
  reason text not null check (reason in ('migration', 'conflict', 'restore')),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  constraint story_progress_backups_unique unique (player_id, story_id, revision)
);

comment on table public.story_progress_backups is 'Copies en lecture seule des progressions remplacées par leur propriétaire.';

create function private.jsonb_text_array(value jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(item order by position), '{}')
  from jsonb_array_elements_text(case when jsonb_typeof(value) = 'array' then value else '[]'::jsonb end)
    with ordinality as t(item, position);
$$;

create function private.enforce_story_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then
      raise exception 'stale_revision' using errcode = 'PT409';
    end if;
    if (select count(*) from public.story_progress where player_id = new.player_id) >= 200 then
      raise exception 'too_many_saves' using errcode = '54000';
    end if;
    new.created_at := now();
  else
    if new.player_id <> old.player_id or new.story_id <> old.story_id then
      raise exception 'immutable_key' using errcode = '42501';
    end if;
    if new.revision <> old.revision + 1 then
      raise exception 'stale_revision' using errcode = 'PT409';
    end if;
    new.created_at := old.created_at;
    -- Une fin découverte reste acquise.
    new.endings_reached := old.endings_reached || array(
      select e from unnest(new.endings_reached) with ordinality as t(e, i)
      where not e = any(old.endings_reached)
      group by e order by min(i)
    );
  end if;

  new.saved_at := now();
  new.updated_at := least(coalesce(new.updated_at, now()), now());

  if new.checkpoint is null then
    new.choices := '[]';
    new.relationships := '{}';
    new.stats := '{}';
    new.unlocked_scenes := '{}';
  else
    new.current_chapter_id := new.checkpoint ->> 'chapterId';
    new.current_scene_id := new.checkpoint ->> 'sceneId';
    new.choices := coalesce(new.checkpoint -> 'history', '[]');
    new.relationships := coalesce(new.checkpoint -> 'relationships', '{}');
    new.stats := coalesce(new.checkpoint -> 'stats', '{}');
    new.unlocked_scenes := private.jsonb_text_array(new.checkpoint -> 'unlockedScenes');
  end if;
  return new;
end;
$$;

create trigger story_progress_enforce
  before insert or update on public.story_progress
  for each row execute function private.enforce_story_progress();

-- Copie la ligne courante du joueur connecté. Ne peut viser aucune autre ligne.
create function private.backup_story_progress(p_story_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid := (select auth.uid());
begin
  if v_player is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  insert into public.story_progress_backups (player_id, story_id, revision, reason, snapshot)
  select s.player_id, s.story_id, s.revision, p_reason, to_jsonb(s)
  from public.story_progress s
  where s.player_id = v_player and s.story_id = p_story_id
  on conflict (player_id, story_id, revision) do nothing;

  -- Conserve les 10 copies les plus récentes par histoire.
  delete from public.story_progress_backups b
  where b.player_id = v_player and b.story_id = p_story_id
    and b.id not in (
      select k.id from public.story_progress_backups k
      where k.player_id = v_player and k.story_id = p_story_id
      order by k.revision desc limit 10
    );
end;
$$;

revoke all on function private.jsonb_text_array(jsonb) from public, anon, authenticated;
revoke all on function private.enforce_story_progress() from public, anon, authenticated;
revoke all on function private.backup_story_progress(text, text) from public, anon, authenticated;
-- Nécessaire pour que la fonction d'écriture (security invoker) puisse archiver.
grant usage on schema private to authenticated;
grant execute on function private.backup_story_progress(text, text) to authenticated;

-- Aucune suppression côté client : elle remettrait la révision à zéro.
revoke all on table public.story_progress from public, anon, authenticated;
grant select, insert, update on table public.story_progress to authenticated;
grant select, insert, update, delete on table public.story_progress to service_role;

revoke all on table public.story_progress_backups from public, anon, authenticated;
grant select on table public.story_progress_backups to authenticated;
grant select, insert, update, delete on table public.story_progress_backups to service_role;

alter table public.story_progress enable row level security;
alter table public.story_progress_backups enable row level security;

create policy "story_progress_select_own" on public.story_progress
  for select to authenticated
  using ((select auth.uid()) = player_id);

create policy "story_progress_insert_own" on public.story_progress
  for insert to authenticated
  with check ((select auth.uid()) = player_id);

create policy "story_progress_update_own" on public.story_progress
  for update to authenticated
  using ((select auth.uid()) = player_id)
  with check ((select auth.uid()) = player_id);

create policy "story_progress_backups_select_own" on public.story_progress_backups
  for select to authenticated
  using ((select auth.uid()) = player_id);

-- Écriture atomique conditionnée par la révision.
-- Renvoie { status: 'saved' | 'conflict', record: <ligne ou null> }.
create function public.save_story_progress(
  p_player_id uuid,
  p_story_id text,
  p_expected_revision integer,
  p_write_id uuid,
  p_data jsonb,
  p_backup_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_player uuid := (select auth.uid());
  v_row public.story_progress;
  v_completed text[];
  v_endings text[];
  v_checkpoint jsonb := nullif(p_data -> 'checkpoint', 'null'::jsonb);
begin
  -- Une écriture préparée pour un compte ne doit jamais aboutir dans un autre.
  if v_player is null or p_player_id is distinct from v_player then
    raise exception 'player_mismatch' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_write_id is null
     or jsonb_typeof(p_data) is distinct from 'object'
     or jsonb_typeof(p_data -> 'completed_chapter_ids') is distinct from 'array'
     or jsonb_typeof(p_data -> 'endings_reached') is distinct from 'array' then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;

  v_completed := array(select jsonb_array_elements_text(p_data -> 'completed_chapter_ids'));
  v_endings := array(select jsonb_array_elements_text(p_data -> 'endings_reached'));

  select * into v_row from public.story_progress
  where player_id = v_player and story_id = p_story_id
  for update;

  if not found then
    if p_expected_revision <> 0 then
      return jsonb_build_object('status', 'conflict', 'record', null);
    end if;
    insert into public.story_progress (
      player_id, story_id, format_version, revision, write_id, current_chapter_id, current_scene_id,
      completed_chapter_ids, endings_reached, checkpoint, chapter_entries, updated_at
    ) values (
      v_player, p_story_id, coalesce((p_data ->> 'format_version')::integer, 1), 1, p_write_id,
      p_data ->> 'current_chapter_id', p_data ->> 'current_scene_id',
      v_completed, v_endings, v_checkpoint, coalesce(p_data -> 'chapter_entries', '{}'),
      coalesce((p_data ->> 'updated_at')::timestamptz, now())
    )
    on conflict (player_id, story_id) do nothing
    returning * into v_row;

    if found then
      return jsonb_build_object('status', 'saved', 'record', to_jsonb(v_row));
    end if;
    -- Création simultanée par un autre appareil.
    select * into v_row from public.story_progress where player_id = v_player and story_id = p_story_id;
    return jsonb_build_object(
      'status', case when v_row.write_id = p_write_id then 'saved' else 'conflict' end,
      'record', to_jsonb(v_row)
    );
  end if;

  if v_row.write_id = p_write_id then
    return jsonb_build_object('status', 'saved', 'record', to_jsonb(v_row));
  end if;
  if v_row.revision <> p_expected_revision then
    return jsonb_build_object('status', 'conflict', 'record', to_jsonb(v_row));
  end if;

  if p_backup_reason is not null then
    perform private.backup_story_progress(p_story_id, p_backup_reason);
  end if;

  update public.story_progress set
    format_version = coalesce((p_data ->> 'format_version')::integer, 1),
    revision = v_row.revision + 1,
    write_id = p_write_id,
    current_chapter_id = p_data ->> 'current_chapter_id',
    current_scene_id = p_data ->> 'current_scene_id',
    completed_chapter_ids = v_completed,
    endings_reached = v_endings,
    checkpoint = v_checkpoint,
    chapter_entries = coalesce(p_data -> 'chapter_entries', '{}'),
    updated_at = coalesce((p_data ->> 'updated_at')::timestamptz, now())
  where player_id = v_player and story_id = p_story_id
  returning * into v_row;

  return jsonb_build_object('status', 'saved', 'record', to_jsonb(v_row));
end;
$$;

revoke all on function public.save_story_progress(uuid, text, integer, uuid, jsonb, text) from public, anon;
grant execute on function public.save_story_progress(uuid, text, integer, uuid, jsonb, text) to authenticated;
