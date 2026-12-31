-- Parties multiples et mémoire narrative relationnelle.
-- Additive : les lignes actuelles de `story_progress` sont conservées.
-- JSONB réservé au scénario publié, aux conditions d'une variante (dans ce scénario)
-- et au détail variable des conséquences d'un choix.

create table public.story_playthroughs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles (id) on delete cascade,
  story_id text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  current_chapter_id text,
  current_scene_id text,
  current_node_id text,
  play_status text not null default 'playing' check (play_status in ('playing', 'chapter_end', 'story_end')),
  ending_id text,
  revision integer not null default 1 check (revision >= 1),
  unlocked_scenes text[] not null default '{}',
  visited_scenes text[] not null default '{}',
  closed_paths text[] not null default '{}',
  completed_chapter_ids text[] not null default '{}',
  player_name text check (player_name is null or char_length(player_name) between 1 and 40),
  stage_background text check (stage_background is null or char_length(stage_background) <= 300),
  stage_character_ids text[] not null default '{}',
  last_write_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  saved_at timestamptz not null default now(),
  constraint story_playthroughs_story_id_format check (story_id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  constraint story_playthroughs_ids_length check (
    coalesce(char_length(current_chapter_id), 0) <= 128
    and coalesce(char_length(current_scene_id), 0) <= 128
    and coalesce(char_length(current_node_id), 0) <= 128
    and coalesce(char_length(ending_id), 0) <= 128
  ),
  constraint story_playthroughs_lists_size check (
    cardinality(unlocked_scenes) <= 500
    and cardinality(visited_scenes) <= 500
    and cardinality(closed_paths) <= 500
    and cardinality(completed_chapter_ids) <= 500
    and array_position(unlocked_scenes, null) is null
    and array_position(visited_scenes, null) is null
    and array_position(closed_paths, null) is null
    and array_position(completed_chapter_ids, null) is null
    and cardinality(stage_character_ids) <= 50
    and array_position(stage_character_ids, null) is null
  )
);

comment on table public.story_playthroughs is
  'Partie d''un joueur dans une histoire. Plusieurs parties par joueur et histoire ; une seule active.';

create unique index story_playthroughs_one_active
  on public.story_playthroughs (player_id, story_id)
  where status = 'active';
create index story_playthroughs_player_story_idx
  on public.story_playthroughs (player_id, story_id, created_at desc);

create table public.playthrough_choices (
  id bigint generated always as identity primary key,
  playthrough_id uuid not null references public.story_playthroughs (id) on delete cascade,
  decided_at timestamptz not null default now(),
  chapter_id text not null check (char_length(chapter_id) between 1 and 128),
  scene_id text not null check (char_length(scene_id) between 1 and 128),
  node_id text not null check (char_length(node_id) between 1 and 128),
  option_id text not null check (char_length(option_id) between 1 and 128),
  -- Effets déclarés du choix, y compris le détail variable (valeur / delta).
  applied_effects jsonb not null default '[]' check (jsonb_typeof(applied_effects) = 'array'),
  constraint playthrough_choices_effects_size check (octet_length(applied_effects::text) <= 100000)
);

comment on table public.playthrough_choices is
  'Décision prise dans une partie : chapitre, scène, nœud, option et effets appliqués.';

create index playthrough_choices_playthrough_idx
  on public.playthrough_choices (playthrough_id, id);

create table public.playthrough_variables (
  playthrough_id uuid not null references public.story_playthroughs (id) on delete cascade,
  slot text not null check (slot in ('variable', 'stat', 'flag', 'relationship')),
  key text not null check (char_length(key) between 1 and 128),
  value_kind text not null check (value_kind in ('number', 'boolean', 'text')),
  value_number double precision,
  value_boolean boolean,
  value_text text,
  character_id text not null default '' check (char_length(character_id) <= 128),
  primary key (playthrough_id, slot, key, character_id),
  constraint playthrough_variables_value_shape check (
    (value_kind = 'number' and value_number is not null and value_boolean is null and value_text is null)
    or (value_kind = 'boolean' and value_boolean is not null and value_number is null and value_text is null)
    or (value_kind = 'text' and value_text is not null and value_number is null and value_boolean is null)
  ),
  constraint playthrough_variables_relationship_character check (
    (slot = 'relationship') = (character_id <> '')
  )
);

comment on table public.playthrough_variables is
  'Variables, statistiques, drapeaux et relations d''une partie. Le personnage n''est renseigné que pour une relation.';

create table public.playthrough_events (
  playthrough_id uuid not null references public.story_playthroughs (id) on delete cascade,
  event_id text not null check (char_length(event_id) between 1 and 128),
  occurred_at timestamptz not null default now(),
  primary key (playthrough_id, event_id)
);

comment on table public.playthrough_events is
  'Événement survenu dans cette partie.';

create table public.playthrough_knowledge (
  playthrough_id uuid not null references public.story_playthroughs (id) on delete cascade,
  character_id text not null check (char_length(character_id) between 1 and 128),
  fact_id text not null check (char_length(fact_id) between 1 and 128),
  source text not null check (source in ('witnessed', 'told', 'present')),
  learned_at timestamptz not null default now(),
  primary key (playthrough_id, character_id, fact_id)
);

comment on table public.playthrough_knowledge is
  'Souvenir d''un personnage dans une partie : fait et source.';

create index playthrough_knowledge_lookup_idx
  on public.playthrough_knowledge (playthrough_id, character_id, fact_id);

alter table public.story_progress
  add column if not exists active_playthrough_id uuid references public.story_playthroughs (id) on delete set null;

create index story_progress_active_playthrough_idx
  on public.story_progress (active_playthrough_id)
  where active_playthrough_id is not null;

-- Droits : lecture propriétaire uniquement. Les écritures passent par les fonctions.
do $$
declare t text;
begin
  foreach t in array array['story_playthroughs', 'playthrough_choices', 'playthrough_variables', 'playthrough_events', 'playthrough_knowledge'] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy story_playthroughs_select_own on public.story_playthroughs
  for select to authenticated
  using ((select auth.uid()) = player_id);

create policy playthrough_choices_select_own on public.playthrough_choices
  for select to authenticated
  using ((select auth.uid()) = (select p.player_id from public.story_playthroughs p where p.id = playthrough_id));

create policy playthrough_variables_select_own on public.playthrough_variables
  for select to authenticated
  using ((select auth.uid()) = (select p.player_id from public.story_playthroughs p where p.id = playthrough_id));

create policy playthrough_events_select_own on public.playthrough_events
  for select to authenticated
  using ((select auth.uid()) = (select p.player_id from public.story_playthroughs p where p.id = playthrough_id));

create policy playthrough_knowledge_select_own on public.playthrough_knowledge
  for select to authenticated
  using ((select auth.uid()) = (select p.player_id from public.story_playthroughs p where p.id = playthrough_id));

-- Moteur SQL : mêmes règles que src/engine (choose / advance / startChapter).

create function private.jsonb_unique_text(p_list jsonb, p_item text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_item is null then coalesce(p_list, '[]'::jsonb)
    when exists (
      select 1 from jsonb_array_elements_text(coalesce(p_list, '[]'::jsonb)) x where x = p_item
    ) then coalesce(p_list, '[]'::jsonb)
    else coalesce(p_list, '[]'::jsonb) || to_jsonb(p_item)
  end;
$$;

create function private.clamp_num(p_value numeric, p_min numeric, p_max numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select least(coalesce(p_max, p_value), greatest(coalesce(p_min, p_value), p_value));
$$;

create function private.in_range(p_value numeric, p_min numeric, p_max numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_min is null or p_value >= p_min) and (p_max is null or p_value <= p_max);
$$;

create function private.find_by_id(p_list jsonb, p_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select e
  from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) e
  where e ->> 'id' = p_id
  limit 1;
$$;

create function private.narrative_chapter(p_narrative jsonb, p_chapter_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb;
begin
  select c into v
  from jsonb_array_elements(coalesce(p_narrative -> 'chapters', '[]'::jsonb)) c
  where c ->> 'chapterId' = p_chapter_id
  limit 1;
  if v is null then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create function private.narrative_scene(p_chapter jsonb, p_scene_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb := p_chapter -> 'scenes' -> p_scene_id;
begin
  if v is null or jsonb_typeof(v) is distinct from 'object' then
    raise exception 'scene_not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create function private.narrative_node(p_scene jsonb, p_node_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb := p_scene -> 'nodes' -> p_node_id;
begin
  if v is null or jsonb_typeof(v) is distinct from 'object' then
    raise exception 'node_not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create function private.resolve_rel_stat(p_narrative jsonb, p_stat text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when p_stat is null or p_stat = '' then (
      select e from jsonb_array_elements(coalesce(p_narrative -> 'relationshipStats', '[]'::jsonb)) e limit 1
    )
    else private.find_by_id(p_narrative -> 'relationshipStats', p_stat)
  end;
$$;

create function private.is_on_stage(p_state jsonb, p_character_id text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_array_elements(coalesce(p_state -> 'stage' -> 'characters', '[]'::jsonb)) c
    where c ->> 'characterId' = p_character_id
  );
$$;

create function private.is_scene_accessible(p_scene jsonb, p_state jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not (
    coalesce(p_scene ->> 'pathId', '') <> ''
    and exists (
      select 1 from jsonb_array_elements_text(coalesce(p_state -> 'closedPaths', '[]'::jsonb)) x
      where x = p_scene ->> 'pathId'
    )
  ) and (
    coalesce(p_scene ->> 'locked', 'false') <> 'true'
    or exists (
      select 1 from jsonb_array_elements_text(coalesce(p_state -> 'unlockedScenes', '[]'::jsonb)) x
      where x = p_scene ->> 'id'
    )
  );
$$;

create function private.read_variable(p_state jsonb, p_narrative jsonb, p_id text, p_character_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_def jsonb;
  v_raw jsonb;
  v_kind text;
  v_num numeric;
begin
  if p_character_id is not null and p_character_id <> '' then
    v_def := private.resolve_rel_stat(p_narrative, p_id);
    if v_def is null then return null; end if;
    v_raw := p_state -> 'relationships' -> p_character_id -> (v_def ->> 'id');
    return to_jsonb(coalesce((v_raw #>> '{}')::numeric, (v_def ->> 'initial')::numeric));
  end if;
  v_def := private.find_by_id(p_narrative -> 'variables', p_id);
  if v_def is not null then
    v_kind := v_def ->> 'kind';
    v_raw := p_state -> 'variables' -> p_id;
    if v_kind = 'number' then
      v_num := case
        when jsonb_typeof(v_raw) = 'number' then (v_raw #>> '{}')::numeric
        else (v_def ->> 'initial')::numeric
      end;
      return to_jsonb(private.clamp_num(
        coalesce(v_num, 0),
        (v_def ->> 'min')::numeric,
        (v_def ->> 'max')::numeric
      ));
    end if;
    if v_kind = 'boolean' then
      return to_jsonb(coalesce(
        case when jsonb_typeof(v_raw) = 'boolean' then (v_raw #>> '{}')::boolean end,
        (v_def ->> 'initial') = 'true'
      ));
    end if;
    return to_jsonb(coalesce(
      case when jsonb_typeof(v_raw) = 'string' then v_raw #>> '{}' end,
      v_def ->> 'initial'
    ));
  end if;
  v_def := private.find_by_id(p_narrative -> 'stats', p_id);
  if v_def is null then return null; end if;
  v_raw := p_state -> 'stats' -> p_id;
  return to_jsonb(coalesce((v_raw #>> '{}')::numeric, (v_def ->> 'initial')::numeric));
end;
$$;

create function private.evaluate_condition(p_condition jsonb, p_state jsonb, p_narrative jsonb)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_type text := p_condition ->> 'type';
  v_value jsonb;
  v_num numeric;
  v_equals jsonb := p_condition -> 'equals';
  v_made boolean;
  v_child jsonb;
  v_any boolean;
begin
  case v_type
    when 'flag' then
      return coalesce((p_state -> 'flags' ->> (p_condition ->> 'flag'))::boolean, false)
        = coalesce((v_equals #>> '{}')::boolean, false);
    when 'relationship' then
      v_value := private.read_variable(p_state, p_narrative, coalesce(p_condition ->> 'stat', ''), p_condition ->> 'characterId');
      if v_value is null then return false; end if;
      return private.in_range((v_value #>> '{}')::numeric, (p_condition ->> 'min')::numeric, (p_condition ->> 'max')::numeric);
    when 'stat' then
      if private.find_by_id(p_narrative -> 'stats', p_condition ->> 'stat') is null then return false; end if;
      v_value := private.read_variable(p_state, p_narrative, p_condition ->> 'stat', null);
      return private.in_range((v_value #>> '{}')::numeric, (p_condition ->> 'min')::numeric, (p_condition ->> 'max')::numeric);
    when 'scene_unlocked' then
      return exists (
        select 1 from jsonb_array_elements_text(coalesce(p_state -> 'unlockedScenes', '[]'::jsonb)) x
        where x = p_condition ->> 'sceneId'
      ) = coalesce((v_equals #>> '{}')::boolean, true);
    when 'scene_visited' then
      return exists (
        select 1 from jsonb_array_elements_text(coalesce(p_state -> 'visitedScenes', '[]'::jsonb)) x
        where x = p_condition ->> 'sceneId'
      ) = coalesce((v_equals #>> '{}')::boolean, true);
    when 'path_closed' then
      return exists (
        select 1 from jsonb_array_elements_text(coalesce(p_state -> 'closedPaths', '[]'::jsonb)) x
        where x = p_condition ->> 'pathId'
      ) = coalesce((v_equals #>> '{}')::boolean, true);
    when 'choice_made' then
      select exists (
        select 1 from jsonb_array_elements(coalesce(p_state -> 'history', '[]'::jsonb)) h
        where h ->> 'chapterId' = coalesce(p_condition ->> 'chapterId', p_state ->> 'chapterId')
          and h ->> 'nodeId' = p_condition ->> 'nodeId'
          and h ->> 'choiceId' = p_condition ->> 'choiceId'
      ) into v_made;
      return v_made = coalesce((v_equals #>> '{}')::boolean, true);
    when 'variable' then
      v_value := private.read_variable(p_state, p_narrative, p_condition ->> 'variable', p_condition ->> 'characterId');
      if v_value is null then return false; end if;
      if jsonb_typeof(v_value) = 'number' then
        v_num := (v_value #>> '{}')::numeric;
        if jsonb_typeof(v_equals) = 'number' and v_num <> (v_equals #>> '{}')::numeric then return false; end if;
        return private.in_range(v_num, (p_condition ->> 'min')::numeric, (p_condition ->> 'max')::numeric);
      end if;
      if jsonb_typeof(v_value) = 'boolean' then
        return (v_value #>> '{}')::boolean = coalesce(
          case when jsonb_typeof(v_equals) = 'boolean' then (v_equals #>> '{}')::boolean end,
          true
        );
      end if;
      return case
        when jsonb_typeof(v_equals) = 'string' then (v_value #>> '{}') = (v_equals #>> '{}')
        else true
      end;
    when 'event_occurred' then
      return exists (
        select 1 from jsonb_array_elements_text(coalesce(p_state -> 'events', '[]'::jsonb)) x
        where x = p_condition ->> 'eventId'
      ) = coalesce((v_equals #>> '{}')::boolean, true);
    when 'knows' then
      return exists (
        select 1 from jsonb_array_elements(coalesce(p_state -> 'knowledge', '[]'::jsonb)) k
        where k ->> 'characterId' = p_condition ->> 'characterId'
          and k ->> 'factId' = p_condition ->> 'factId'
          and (p_condition ->> 'source' is null or k ->> 'source' = p_condition ->> 'source')
      ) = coalesce((v_equals #>> '{}')::boolean, true);
    when 'any' then
      v_any := false;
      for v_child in select value from jsonb_array_elements(coalesce(p_condition -> 'conditions', '[]'::jsonb))
      loop
        if private.evaluate_condition(v_child, p_state, p_narrative) then
          v_any := true;
          exit;
        end if;
      end loop;
      return v_any;
    when 'not' then
      return not private.evaluate_condition(p_condition -> 'condition', p_state, p_narrative);
    else
      return false;
  end case;
end;
$$;

create function private.meets_conditions(p_conditions jsonb, p_state jsonb, p_narrative jsonb)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_child jsonb;
begin
  if p_conditions is null or jsonb_typeof(p_conditions) is distinct from 'array' then
    return true;
  end if;
  for v_child in select value from jsonb_array_elements(p_conditions)
  loop
    if not private.evaluate_condition(v_child, p_state, p_narrative) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create function private.apply_effects(p_state jsonb, p_effects jsonb, p_narrative jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_state jsonb := p_state;
  v_effect jsonb;
  v_type text;
  v_def jsonb;
  v_stat text;
  v_char text;
  v_rels jsonb;
  v_char_stats jsonb;
  v_current numeric;
  v_next numeric;
  v_kind text;
  v_raw jsonb;
  v_start numeric;
  v_knowledge jsonb;
  v_exists boolean;
begin
  if p_effects is null or jsonb_typeof(p_effects) is distinct from 'array' then
    return v_state;
  end if;
  for v_effect in select value from jsonb_array_elements(p_effects)
  loop
    if v_state ->> 'status' = 'story_end' then
      return v_state;
    end if;
    v_type := v_effect ->> 'type';
    if v_type = 'set_flag' then
      v_state := jsonb_set(v_state, array['flags', v_effect ->> 'flag'], coalesce(v_effect -> 'value', 'false'::jsonb));
    elsif v_type = 'relationship' then
      v_def := private.resolve_rel_stat(p_narrative, v_effect ->> 'stat');
      if v_def is not null then
        v_char := v_effect ->> 'characterId';
        v_stat := v_def ->> 'id';
        v_rels := coalesce(v_state -> 'relationships', '{}'::jsonb);
        v_char_stats := coalesce(v_rels -> v_char, '{}'::jsonb);
        v_current := coalesce((v_char_stats ->> v_stat)::numeric, (v_def ->> 'initial')::numeric);
        v_next := private.clamp_num(
          v_current + coalesce((v_effect ->> 'delta')::numeric, 0),
          (v_def ->> 'min')::numeric,
          (v_def ->> 'max')::numeric
        );
        v_char_stats := jsonb_set(v_char_stats, array[v_stat], to_jsonb(v_next));
        v_rels := jsonb_set(v_rels, array[v_char], v_char_stats);
        v_state := jsonb_set(v_state, '{relationships}', v_rels);
      end if;
    elsif v_type = 'stat' then
      v_def := private.find_by_id(p_narrative -> 'stats', v_effect ->> 'stat');
      if v_def is not null then
        v_stat := v_def ->> 'id';
        v_current := coalesce((v_state -> 'stats' ->> v_stat)::numeric, (v_def ->> 'initial')::numeric);
        if v_effect ? 'value' and jsonb_typeof(v_effect -> 'value') = 'number' then
          v_current := (v_effect ->> 'value')::numeric;
        end if;
        v_next := private.clamp_num(
          v_current + coalesce((v_effect ->> 'delta')::numeric, 0),
          (v_def ->> 'min')::numeric,
          (v_def ->> 'max')::numeric
        );
        v_state := jsonb_set(v_state, array['stats', v_stat], to_jsonb(v_next));
      end if;
    elsif v_type = 'unlock_scene' then
      v_state := jsonb_set(v_state, '{unlockedScenes}', private.jsonb_unique_text(v_state -> 'unlockedScenes', v_effect ->> 'sceneId'));
    elsif v_type = 'close_path' then
      v_state := jsonb_set(v_state, '{closedPaths}', private.jsonb_unique_text(v_state -> 'closedPaths', v_effect ->> 'pathId'));
    elsif v_type = 'trigger_ending' then
      v_state := v_state || jsonb_build_object('nodeId', null, 'status', 'story_end', 'endingId', v_effect ->> 'endingId');
    elsif v_type = 'set_variable' then
      v_def := private.find_by_id(p_narrative -> 'variables', v_effect ->> 'variable');
      if v_def is not null then
        v_kind := v_def ->> 'kind';
        v_raw := coalesce(v_state -> 'variables', '{}'::jsonb) -> (v_def ->> 'id');
        if v_kind = 'number' then
          if v_effect ? 'value' and jsonb_typeof(v_effect -> 'value') = 'number' then
            v_start := (v_effect ->> 'value')::numeric;
          elsif jsonb_typeof(v_raw) = 'number' then
            v_start := (v_raw #>> '{}')::numeric;
          else
            v_start := (v_def ->> 'initial')::numeric;
          end if;
          v_next := private.clamp_num(
            coalesce(v_start, 0) + coalesce((v_effect ->> 'delta')::numeric, 0),
            (v_def ->> 'min')::numeric,
            (v_def ->> 'max')::numeric
          );
          v_state := jsonb_set(coalesce(v_state, '{}'::jsonb), array['variables'], coalesce(v_state -> 'variables', '{}'::jsonb));
          v_state := jsonb_set(v_state, array['variables', v_def ->> 'id'], to_jsonb(v_next));
        elsif v_effect ? 'value' then
          if v_kind = 'boolean' then
            v_state := jsonb_set(v_state, array['variables'], coalesce(v_state -> 'variables', '{}'::jsonb));
            v_state := jsonb_set(
              v_state,
              array['variables', v_def ->> 'id'],
              to_jsonb(coalesce((v_effect -> 'value' #>> '{}')::boolean, (v_def ->> 'initial') = 'true'))
            );
          elsif v_kind = 'text' then
            v_state := jsonb_set(v_state, array['variables'], coalesce(v_state -> 'variables', '{}'::jsonb));
            v_state := jsonb_set(
              v_state,
              array['variables', v_def ->> 'id'],
              to_jsonb(coalesce(v_effect ->> 'value', v_def ->> 'initial'))
            );
          end if;
        end if;
      end if;
    elsif v_type = 'record_event' then
      v_state := jsonb_set(v_state, '{events}', private.jsonb_unique_text(v_state -> 'events', v_effect ->> 'eventId'));
    elsif v_type = 'grant_knowledge' then
      if private.is_on_stage(v_state, v_effect ->> 'characterId') then
        v_knowledge := coalesce(v_state -> 'knowledge', '[]'::jsonb);
        select exists (
          select 1 from jsonb_array_elements(v_knowledge) k
          where k ->> 'characterId' = v_effect ->> 'characterId' and k ->> 'factId' = v_effect ->> 'factId'
        ) into v_exists;
        if not v_exists then
          v_state := jsonb_set(
            v_state,
            '{knowledge}',
            v_knowledge || jsonb_build_array(jsonb_build_object(
              'characterId', v_effect ->> 'characterId',
              'factId', v_effect ->> 'factId',
              'source', v_effect ->> 'source'
            ))
          );
        end if;
      end if;
    end if;
  end loop;
  return v_state;
end;
$$;

create function private.reach_ending(p_narrative jsonb, p_state jsonb, p_ending_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if private.find_by_id(p_narrative -> 'endings', p_ending_id) is null then
    raise exception 'unknown_ending' using errcode = 'P0002';
  end if;
  return p_state || jsonb_build_object('status', 'story_end', 'endingId', p_ending_id);
end;
$$;

create function private.settle_state(p_narrative jsonb, p_state jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when p_state ->> 'status' = 'story_end' and coalesce(p_state ->> 'endingId', '') <> ''
      then private.reach_ending(p_narrative, p_state, p_state ->> 'endingId')
    else p_state
  end;
$$;

create function private.choice_availability(p_choice jsonb, p_state jsonb, p_narrative jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_path text := p_choice ->> 'pathId';
  v_scene_id text;
  v_chapter jsonb;
  v_scene jsonb;
  v_after jsonb;
begin
  if coalesce(v_path, '') <> '' and exists (
    select 1 from jsonb_array_elements_text(coalesce(p_state -> 'closedPaths', '[]'::jsonb)) x where x = v_path
  ) then
    return 'closed';
  end if;
  if not private.meets_conditions(p_choice -> 'conditions', p_state, p_narrative) then
    return 'locked';
  end if;
  if jsonb_typeof(p_choice -> 'next') = 'object' then
    v_scene_id := p_choice -> 'next' ->> 'sceneId';
  end if;
  if v_scene_id is not null then
    v_chapter := private.narrative_chapter(p_narrative, p_state ->> 'chapterId');
    v_scene := v_chapter -> 'scenes' -> v_scene_id;
    if v_scene is not null and v_scene ->> 'fallbackSceneId' is null and not private.is_scene_accessible(v_scene, p_state) then
      v_after := private.apply_effects(p_state, p_choice -> 'effects', p_narrative);
      if v_after ->> 'status' is distinct from 'story_end' and not private.is_scene_accessible(v_scene, v_after) then
        if coalesce(v_scene ->> 'pathId', '') <> '' and exists (
          select 1 from jsonb_array_elements_text(coalesce(v_after -> 'closedPaths', '[]'::jsonb)) x
          where x = v_scene ->> 'pathId'
        ) then
          return 'closed';
        end if;
        return 'locked';
      end if;
    end if;
  end if;
  if p_choice ? 'cost' and p_choice -> 'cost' is not null and jsonb_typeof(p_choice -> 'cost') <> 'null' then
    return 'requires_payment';
  end if;
  return 'available';
end;
$$;

create function private.enter_target(p_narrative jsonb, p_state jsonb, p_target jsonb, p_force boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_current jsonb := p_state;
  v_next jsonb := p_target;
  v_force boolean := p_force;
  v_chapter jsonb;
  v_scene jsonb;
  v_node jsonb;
  v_node_id text;
  v_hop integer;
  v_playable boolean;
  v_match jsonb;
  v_branch jsonb;
begin
  v_chapter := private.narrative_chapter(p_narrative, v_current ->> 'chapterId');
  for v_hop in 1..50 loop
    if jsonb_typeof(v_next) = 'object' and v_next ? 'endingId' then
      return private.reach_ending(p_narrative, v_current || jsonb_build_object('nodeId', null), v_next ->> 'endingId');
    end if;

    if jsonb_typeof(v_next) = 'string' then
      v_node_id := v_next #>> '{}';
    else
      v_scene := private.narrative_scene(v_chapter, v_next ->> 'sceneId');
      if not private.is_scene_accessible(v_scene, v_current) then
        if v_scene ->> 'fallbackSceneId' is null then
          raise exception 'scene_inaccessible' using errcode = 'P0001';
        end if;
        v_next := jsonb_build_object('sceneId', v_scene ->> 'fallbackSceneId');
        continue;
      end if;
      if v_force or (v_scene ->> 'id') is distinct from (v_current ->> 'sceneId') then
        v_force := false;
        v_current := jsonb_set(v_current, '{sceneId}', to_jsonb(v_scene ->> 'id'));
        v_current := jsonb_set(v_current, '{visitedScenes}', private.jsonb_unique_text(v_current -> 'visitedScenes', v_scene ->> 'id'));
        if v_scene -> 'stage' is not null and jsonb_typeof(v_scene -> 'stage') = 'object' then
          v_current := jsonb_set(v_current, '{stage}', v_scene -> 'stage');
        end if;
        v_current := v_current - 'lookChosenFor';
        v_current := private.settle_state(p_narrative, private.apply_effects(v_current, v_scene -> 'effects', p_narrative));
        if v_current ->> 'status' = 'story_end' then
          return v_current;
        end if;
      end if;
      v_node_id := coalesce(v_next ->> 'nodeId', v_scene ->> 'startNodeId');
    end if;

    v_scene := private.narrative_scene(v_chapter, v_current ->> 'sceneId');
    v_node := private.narrative_node(v_scene, v_node_id);
    v_current := jsonb_set(v_current, '{nodeId}', to_jsonb(v_node ->> 'id'));
    if v_node -> 'stage' is not null and jsonb_typeof(v_node -> 'stage') = 'object' then
      v_current := jsonb_set(v_current, '{stage}', v_node -> 'stage');
    end if;

    case v_node ->> 'type'
      when 'dialogue' then
        return private.settle_state(p_narrative, private.apply_effects(v_current, v_node -> 'effects', p_narrative));
      when 'branch' then
        v_match := null;
        for v_branch in select value from jsonb_array_elements(coalesce(v_node -> 'branches', '[]'::jsonb))
        loop
          if v_match is null and private.meets_conditions(v_branch -> 'conditions', v_current, p_narrative) then
            v_match := v_branch;
          end if;
        end loop;
        v_current := private.settle_state(p_narrative, private.apply_effects(v_current, v_match -> 'effects', p_narrative));
        if v_current ->> 'status' = 'story_end' then
          return v_current;
        end if;
        v_next := coalesce(v_match -> 'next', v_node -> 'fallback');
      when 'choice' then
        v_playable := false;
        for v_branch in select value from jsonb_array_elements(coalesce(v_node -> 'choices', '[]'::jsonb))
        loop
          if private.choice_availability(v_branch, v_current, p_narrative) = 'available' then
            v_playable := true;
            exit;
          end if;
        end loop;
        if v_playable or not (v_node ? 'fallback') or v_node -> 'fallback' is null or jsonb_typeof(v_node -> 'fallback') = 'null' then
          return v_current;
        end if;
        v_next := v_node -> 'fallback';
      when 'end' then
        v_current := private.settle_state(p_narrative, private.apply_effects(v_current, v_node -> 'effects', p_narrative));
        if v_current ->> 'status' = 'story_end' then
          return v_current;
        end if;
        if coalesce(v_node ->> 'endingId', '') <> '' then
          return private.reach_ending(p_narrative, v_current, v_node ->> 'endingId');
        end if;
        return v_current || jsonb_build_object('status', 'chapter_end');
      else
        raise exception 'unknown_node_type' using errcode = 'P0001';
    end case;
  end loop;
  raise exception 'branch_loop' using errcode = 'P0001';
end;
$$;

create function private.initial_consequences(p_narrative jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_stats jsonb := '{}'::jsonb;
  v_vars jsonb := '{}'::jsonb;
  v_rels jsonb := '{}'::jsonb;
  v_def jsonb;
  v_char text;
  v_values jsonb;
  v_stat jsonb;
  v_filled jsonb;
begin
  for v_def in select value from jsonb_array_elements(coalesce(p_narrative -> 'stats', '[]'::jsonb))
  loop
    v_stats := jsonb_set(
      v_stats,
      array[v_def ->> 'id'],
      to_jsonb(private.clamp_num((v_def ->> 'initial')::numeric, (v_def ->> 'min')::numeric, (v_def ->> 'max')::numeric))
    );
  end loop;
  for v_def in select value from jsonb_array_elements(coalesce(p_narrative -> 'variables', '[]'::jsonb))
  loop
    if v_def ->> 'kind' = 'number' then
      v_vars := jsonb_set(v_vars, array[v_def ->> 'id'], to_jsonb(private.clamp_num(
        (v_def ->> 'initial')::numeric, (v_def ->> 'min')::numeric, (v_def ->> 'max')::numeric
      )));
    elsif v_def ->> 'kind' = 'boolean' then
      v_vars := jsonb_set(v_vars, array[v_def ->> 'id'], to_jsonb((v_def ->> 'initial') = 'true'));
    else
      v_vars := jsonb_set(v_vars, array[v_def ->> 'id'], to_jsonb(coalesce(v_def ->> 'initial', '')));
    end if;
  end loop;
  if jsonb_typeof(p_narrative -> 'initialRelationships') = 'object' then
    for v_char, v_values in select key, value from jsonb_each(p_narrative -> 'initialRelationships')
    loop
      v_filled := '{}'::jsonb;
      for v_stat in select value from jsonb_array_elements(coalesce(p_narrative -> 'relationshipStats', '[]'::jsonb))
      loop
        v_filled := jsonb_set(
          v_filled,
          array[v_stat ->> 'id'],
          to_jsonb(private.clamp_num(
            coalesce((v_values ->> (v_stat ->> 'id'))::numeric, (v_stat ->> 'initial')::numeric),
            (v_stat ->> 'min')::numeric,
            (v_stat ->> 'max')::numeric
          ))
        );
      end loop;
      v_rels := jsonb_set(v_rels, array[v_char], v_filled);
    end loop;
  end if;
  return jsonb_build_object(
    'flags', '{}'::jsonb,
    'stats', v_stats,
    'relationships', v_rels,
    'unlockedScenes', '[]'::jsonb,
    'visitedScenes', '[]'::jsonb,
    'closedPaths', '[]'::jsonb,
    'history', '[]'::jsonb,
    'variables', v_vars,
    'events', '[]'::jsonb,
    'knowledge', '[]'::jsonb
  );
end;
$$;

create function private.start_chapter_state(p_narrative jsonb, p_chapter_id text, p_carry jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_chapter jsonb := private.narrative_chapter(p_narrative, p_chapter_id);
  v_base jsonb := private.initial_consequences(p_narrative);
  v_state jsonb;
begin
  v_state := v_base || coalesce(p_carry, '{}'::jsonb);
  v_state := jsonb_set(v_state, '{variables}', coalesce(v_base -> 'variables', '{}'::jsonb) || coalesce(p_carry -> 'variables', '{}'::jsonb));
  if p_carry -> 'events' is null then
    v_state := jsonb_set(v_state, '{events}', coalesce(v_base -> 'events', '[]'::jsonb));
  end if;
  if p_carry -> 'knowledge' is null then
    v_state := jsonb_set(v_state, '{knowledge}', coalesce(v_base -> 'knowledge', '[]'::jsonb));
  end if;
  v_state := v_state || jsonb_build_object(
    'storyId', p_narrative ->> 'storyId',
    'chapterId', p_chapter_id,
    'sceneId', v_chapter ->> 'startSceneId',
    'nodeId', null,
    'stage', null,
    'status', 'playing',
    'endingId', null
  );
  return private.enter_target(
    p_narrative,
    v_state,
    jsonb_build_object('sceneId', v_chapter ->> 'startSceneId'),
    true
  );
end;
$$;

create function private.choose_in_state(p_narrative jsonb, p_state jsonb, p_choice_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_chapter jsonb;
  v_scene jsonb;
  v_node jsonb;
  v_choice jsonb;
  v_record jsonb;
  v_next jsonb;
begin
  if p_state ->> 'status' is distinct from 'playing' then
    return null;
  end if;
  if coalesce(p_state ->> 'nodeId', '') = '' then
    return null;
  end if;
  v_chapter := private.narrative_chapter(p_narrative, p_state ->> 'chapterId');
  v_scene := private.narrative_scene(v_chapter, p_state ->> 'sceneId');
  v_node := private.narrative_node(v_scene, p_state ->> 'nodeId');
  if v_node ->> 'type' is distinct from 'choice' then
    return null;
  end if;
  select c into v_choice
  from jsonb_array_elements(coalesce(v_node -> 'choices', '[]'::jsonb)) c
  where c ->> 'id' = p_choice_id
  limit 1;
  if v_choice is null or private.choice_availability(v_choice, p_state, p_narrative) is distinct from 'available' then
    return null;
  end if;
  v_record := jsonb_build_object(
    'chapterId', p_state ->> 'chapterId',
    'sceneId', p_state ->> 'sceneId',
    'nodeId', v_node ->> 'id',
    'choiceId', p_choice_id
  );
  v_next := private.settle_state(
    p_narrative,
    private.apply_effects(
      jsonb_set(p_state, '{history}', coalesce(p_state -> 'history', '[]'::jsonb) || jsonb_build_array(v_record)),
      v_choice -> 'effects',
      p_narrative
    )
  );
  if v_next ->> 'status' = 'story_end' then
    return jsonb_build_object('state', v_next, 'effects', coalesce(v_choice -> 'effects', '[]'::jsonb), 'choice', v_record);
  end if;
  v_next := private.enter_target(p_narrative, v_next, v_choice -> 'next', false);
  return jsonb_build_object('state', v_next, 'effects', coalesce(v_choice -> 'effects', '[]'::jsonb), 'choice', v_record);
end;
$$;

create function private.advance_in_state(p_narrative jsonb, p_state jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_chapter jsonb;
  v_scene jsonb;
  v_node jsonb;
begin
  if p_state ->> 'status' is distinct from 'playing' then
    return p_state;
  end if;
  if coalesce(p_state ->> 'nodeId', '') = '' then
    return p_state;
  end if;
  v_chapter := private.narrative_chapter(p_narrative, p_state ->> 'chapterId');
  v_scene := private.narrative_scene(v_chapter, p_state ->> 'sceneId');
  v_node := private.narrative_node(v_scene, p_state ->> 'nodeId');
  if v_node ->> 'type' is distinct from 'dialogue' then
    return p_state;
  end if;
  return private.enter_target(p_narrative, p_state, v_node -> 'next', false);
end;
$$;

create function private.extract_carry(p_state jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'flags', p_state -> 'flags',
    'stats', p_state -> 'stats',
    'relationships', p_state -> 'relationships',
    'unlockedScenes', p_state -> 'unlockedScenes',
    'visitedScenes', p_state -> 'visitedScenes',
    'closedPaths', p_state -> 'closedPaths',
    'history', p_state -> 'history',
    'playerName', p_state -> 'playerName',
    'variables', p_state -> 'variables',
    'events', p_state -> 'events',
    'knowledge', p_state -> 'knowledge'
  ));
$$;

create function private.load_playthrough_state(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
  v_flags jsonb;
  v_stats jsonb;
  v_vars jsonb;
  v_rels jsonb;
  v_events jsonb;
  v_knowledge jsonb;
  v_history jsonb;
  v_state jsonb;
begin
  select * into v_row from public.story_playthroughs where id = p_id;
  if not found then
    raise exception 'playthrough_not_found' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_object_agg(key, to_jsonb(value_boolean)), '{}'::jsonb)
    into v_flags from public.playthrough_variables where playthrough_id = p_id and slot = 'flag';
  select coalesce(jsonb_object_agg(key, to_jsonb(value_number)), '{}'::jsonb)
    into v_stats from public.playthrough_variables where playthrough_id = p_id and slot = 'stat';
  select coalesce(jsonb_object_agg(
    key,
    case value_kind
      when 'number' then to_jsonb(value_number)
      when 'boolean' then to_jsonb(value_boolean)
      else to_jsonb(value_text)
    end
  ), '{}'::jsonb)
    into v_vars from public.playthrough_variables where playthrough_id = p_id and slot = 'variable';
  select coalesce(jsonb_object_agg(character_id, stats), '{}'::jsonb) into v_rels
  from (
    select character_id, jsonb_object_agg(key, to_jsonb(value_number)) as stats
    from public.playthrough_variables
    where playthrough_id = p_id and slot = 'relationship' and character_id <> ''
    group by character_id
  ) s;
  select coalesce(jsonb_agg(event_id order by occurred_at, event_id), '[]'::jsonb)
    into v_events from public.playthrough_events where playthrough_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'characterId', character_id, 'factId', fact_id, 'source', source
  ) order by learned_at, character_id, fact_id), '[]'::jsonb)
    into v_knowledge from public.playthrough_knowledge where playthrough_id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'chapterId', chapter_id, 'sceneId', scene_id, 'nodeId', node_id, 'choiceId', option_id
  ) order by id), '[]'::jsonb)
    into v_history from public.playthrough_choices where playthrough_id = p_id;
  v_state := jsonb_build_object(
    'storyId', v_row.story_id,
    'chapterId', v_row.current_chapter_id,
    'sceneId', v_row.current_scene_id,
    'nodeId', v_row.current_node_id,
    'status', v_row.play_status,
    'endingId', v_row.ending_id,
    'flags', v_flags,
    'stats', v_stats,
    'relationships', v_rels,
    'unlockedScenes', to_jsonb(v_row.unlocked_scenes),
    'visitedScenes', to_jsonb(v_row.visited_scenes),
    'closedPaths', to_jsonb(v_row.closed_paths),
    'history', v_history,
    'variables', v_vars,
    'events', v_events,
    'knowledge', v_knowledge,
    'stage', jsonb_build_object(
      'background', coalesce(v_row.stage_background, ''),
      'characters', coalesce((
        select jsonb_agg(jsonb_build_object('characterId', cid, 'position', 'center'))
        from unnest(v_row.stage_character_ids) as cid
      ), '[]'::jsonb)
    )
  );
  if v_row.player_name is not null then
    v_state := jsonb_set(v_state, '{playerName}', to_jsonb(v_row.player_name));
  end if;
  return v_state;
end;
$$;

create function private.persist_playthrough_state(
  p_id uuid,
  p_state jsonb,
  p_choice jsonb default null,
  p_effects jsonb default null,
  p_write_id uuid default null
)
returns public.story_playthroughs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
  v_key text;
  v_val jsonb;
  v_char text;
  v_stats jsonb;
  v_stat text;
  v_item jsonb;
  v_completed text[];
begin
  select * into v_row from public.story_playthroughs where id = p_id for update;
  v_completed := v_row.completed_chapter_ids;
  if p_state ->> 'status' is distinct from 'playing' then
    v_completed := array(
      select distinct x from unnest(v_completed || array[p_state ->> 'chapterId']) as x where x is not null
    );
  end if;

  update public.story_playthroughs set
    current_chapter_id = p_state ->> 'chapterId',
    current_scene_id = p_state ->> 'sceneId',
    current_node_id = case when p_state -> 'nodeId' is null or jsonb_typeof(p_state -> 'nodeId') = 'null' then null else p_state ->> 'nodeId' end,
    play_status = p_state ->> 'status',
    ending_id = case when p_state -> 'endingId' is null or jsonb_typeof(p_state -> 'endingId') = 'null' then null else p_state ->> 'endingId' end,
    revision = v_row.revision + 1,
    unlocked_scenes = coalesce(private.jsonb_text_array(p_state -> 'unlockedScenes'), '{}'),
    visited_scenes = coalesce(private.jsonb_text_array(p_state -> 'visitedScenes'), '{}'),
    closed_paths = coalesce(private.jsonb_text_array(p_state -> 'closedPaths'), '{}'),
    completed_chapter_ids = v_completed,
    player_name = nullif(p_state ->> 'playerName', ''),
    stage_background = nullif(p_state -> 'stage' ->> 'background', ''),
    stage_character_ids = coalesce((
      select array_agg(c ->> 'characterId')
      from jsonb_array_elements(coalesce(p_state -> 'stage' -> 'characters', '[]'::jsonb)) c
      where coalesce(c ->> 'characterId', '') <> ''
    ), '{}'),
    last_write_id = coalesce(p_write_id, v_row.last_write_id),
    updated_at = now(),
    saved_at = now()
  where id = p_id
  returning * into v_row;

  delete from public.playthrough_variables where playthrough_id = p_id;
  for v_key, v_val in select key, value from jsonb_each(coalesce(p_state -> 'flags', '{}'::jsonb))
  loop
    insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_boolean)
    values (p_id, 'flag', v_key, 'boolean', (v_val #>> '{}')::boolean);
  end loop;
  for v_key, v_val in select key, value from jsonb_each(coalesce(p_state -> 'stats', '{}'::jsonb))
  loop
    insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_number)
    values (p_id, 'stat', v_key, 'number', (v_val #>> '{}')::double precision);
  end loop;
  for v_key, v_val in select key, value from jsonb_each(coalesce(p_state -> 'variables', '{}'::jsonb))
  loop
    if jsonb_typeof(v_val) = 'number' then
      insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_number)
      values (p_id, 'variable', v_key, 'number', (v_val #>> '{}')::double precision);
    elsif jsonb_typeof(v_val) = 'boolean' then
      insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_boolean)
      values (p_id, 'variable', v_key, 'boolean', (v_val #>> '{}')::boolean);
    else
      insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_text)
      values (p_id, 'variable', v_key, 'text', v_val #>> '{}');
    end if;
  end loop;
  for v_char, v_stats in select key, value from jsonb_each(coalesce(p_state -> 'relationships', '{}'::jsonb))
  loop
    for v_stat, v_val in select key, value from jsonb_each(v_stats)
    loop
      insert into public.playthrough_variables (playthrough_id, slot, key, value_kind, value_number, character_id)
      values (p_id, 'relationship', v_stat, 'number', (v_val #>> '{}')::double precision, v_char);
    end loop;
  end loop;

  delete from public.playthrough_events where playthrough_id = p_id;
  insert into public.playthrough_events (playthrough_id, event_id)
  select p_id, e from jsonb_array_elements_text(coalesce(p_state -> 'events', '[]'::jsonb)) e
  on conflict do nothing;

  delete from public.playthrough_knowledge where playthrough_id = p_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_state -> 'knowledge', '[]'::jsonb))
  loop
    insert into public.playthrough_knowledge (playthrough_id, character_id, fact_id, source)
    values (p_id, v_item ->> 'characterId', v_item ->> 'factId', coalesce(v_item ->> 'source', 'present'))
    on conflict do nothing;
  end loop;

  if p_choice is not null then
    insert into public.playthrough_choices (playthrough_id, chapter_id, scene_id, node_id, option_id, applied_effects)
    values (
      p_id,
      p_choice ->> 'chapterId',
      p_choice ->> 'sceneId',
      p_choice ->> 'nodeId',
      p_choice ->> 'choiceId',
      coalesce(p_effects, '[]'::jsonb)
    );
  end if;

  return v_row;
end;
$$;

create function private.checkpoint_from_state(p_narrative jsonb, p_state jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_chapter jsonb;
  v_scene jsonb;
  v_node jsonb;
  v_stage jsonb := '{"background":"","characters":[]}'::jsonb;
  v_checkpoint jsonb;
begin
  if coalesce(p_state ->> 'chapterId', '') <> '' and coalesce(p_state ->> 'sceneId', '') <> '' then
    v_chapter := private.narrative_chapter(p_narrative, p_state ->> 'chapterId');
    v_scene := private.narrative_scene(v_chapter, p_state ->> 'sceneId');
    if coalesce(p_state ->> 'nodeId', '') <> '' then
      v_node := v_scene -> 'nodes' -> (p_state ->> 'nodeId');
    end if;
    if v_node -> 'stage' is not null and jsonb_typeof(v_node -> 'stage') = 'object' then
      v_stage := v_node -> 'stage';
    elsif v_scene -> 'stage' is not null and jsonb_typeof(v_scene -> 'stage') = 'object' then
      v_stage := v_scene -> 'stage';
    elsif p_state -> 'stage' is not null and jsonb_typeof(p_state -> 'stage') = 'object' then
      v_stage := p_state -> 'stage';
    end if;
  end if;
  v_checkpoint := jsonb_build_object(
    'storyId', p_state ->> 'storyId',
    'chapterId', p_state ->> 'chapterId',
    'sceneId', p_state ->> 'sceneId',
    'nodeId', p_state -> 'nodeId',
    'status', p_state ->> 'status',
    'endingId', p_state -> 'endingId',
    'flags', coalesce(p_state -> 'flags', '{}'::jsonb),
    'stats', coalesce(p_state -> 'stats', '{}'::jsonb),
    'relationships', coalesce(p_state -> 'relationships', '{}'::jsonb),
    'unlockedScenes', coalesce(p_state -> 'unlockedScenes', '[]'::jsonb),
    'visitedScenes', coalesce(p_state -> 'visitedScenes', '[]'::jsonb),
    'closedPaths', coalesce(p_state -> 'closedPaths', '[]'::jsonb),
    'history', coalesce(p_state -> 'history', '[]'::jsonb),
    'stage', v_stage
  );
  if p_state -> 'variables' is not null and p_state -> 'variables' <> '{}'::jsonb then
    v_checkpoint := jsonb_set(v_checkpoint, '{variables}', p_state -> 'variables');
  end if;
  if jsonb_typeof(p_state -> 'events') = 'array' and jsonb_array_length(p_state -> 'events') > 0 then
    v_checkpoint := jsonb_set(v_checkpoint, '{events}', p_state -> 'events');
  end if;
  if jsonb_typeof(p_state -> 'knowledge') = 'array' and jsonb_array_length(p_state -> 'knowledge') > 0 then
    v_checkpoint := jsonb_set(v_checkpoint, '{knowledge}', p_state -> 'knowledge');
  end if;
  if coalesce(p_state ->> 'playerName', '') <> '' then
    v_checkpoint := jsonb_set(v_checkpoint, '{playerName}', p_state -> 'playerName');
  end if;
  return v_checkpoint;
end;
$$;

create function private.mirror_active_progress(
  p_player uuid,
  p_story_id text,
  p_playthrough_id uuid,
  p_narrative jsonb,
  p_state jsonb,
  p_completed text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.story_progress;
  v_checkpoint jsonb := private.checkpoint_from_state(p_narrative, p_state);
  v_endings text[] := '{}';
begin
  if p_state ->> 'endingId' is not null and jsonb_typeof(p_state -> 'endingId') <> 'null' then
    v_endings := array[p_state ->> 'endingId'];
  end if;
  select * into v_row from public.story_progress where player_id = p_player and story_id = p_story_id for update;
  if not found then
    insert into public.story_progress (
      player_id, story_id, format_version, revision, write_id,
      current_chapter_id, current_scene_id, completed_chapter_ids, endings_reached,
      checkpoint, chapter_entries, updated_at, active_playthrough_id
    ) values (
      p_player, p_story_id, 1, 1, gen_random_uuid(),
      p_state ->> 'chapterId', p_state ->> 'sceneId', p_completed, v_endings,
      v_checkpoint, jsonb_build_object(p_state ->> 'chapterId', private.extract_carry(p_state)),
      now(), p_playthrough_id
    );
    return;
  end if;
  update public.story_progress set
    revision = v_row.revision + 1,
    write_id = gen_random_uuid(),
    current_chapter_id = p_state ->> 'chapterId',
    current_scene_id = p_state ->> 'sceneId',
    completed_chapter_ids = p_completed,
    endings_reached = v_endings,
    checkpoint = v_checkpoint,
    updated_at = now(),
    active_playthrough_id = p_playthrough_id
  where player_id = p_player and story_id = p_story_id;
end;
$$;

create function private.playthrough_snapshot(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
begin
  select * into v_row from public.story_playthroughs where id = p_id;
  return jsonb_build_object(
    'playthrough', to_jsonb(v_row),
    'choices', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.id) from public.playthrough_choices c where c.playthrough_id = p_id
    ), '[]'::jsonb),
    'variables', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.slot, v.key, v.character_id)
      from public.playthrough_variables v where v.playthrough_id = p_id
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.occurred_at, e.event_id)
      from public.playthrough_events e where e.playthrough_id = p_id
    ), '[]'::jsonb),
    'knowledge', coalesce((
      select jsonb_agg(to_jsonb(k) order by k.learned_at, k.character_id, k.fact_id)
      from public.playthrough_knowledge k where k.playthrough_id = p_id
    ), '[]'::jsonb)
  );
end;
$$;

create function private.require_own_playthrough(p_id uuid, p_lock boolean)
returns public.story_playthroughs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid := (select auth.uid());
  v_row public.story_playthroughs;
begin
  if v_player is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_lock then
    select * into v_row from public.story_playthroughs where id = p_id for update;
  else
    select * into v_row from public.story_playthroughs where id = p_id;
  end if;
  if not found or v_row.player_id is distinct from v_player then
    raise exception 'playthrough_not_found' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

create function private.published_narrative(p_story_id text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb;
begin
  select narrative into v from public.published_stories where story_id = p_story_id;
  if v is null or jsonb_typeof(v) is distinct from 'object' then
    raise exception 'story_not_published' using errcode = 'P0002';
  end if;
  if v ->> 'storyId' is distinct from p_story_id then
    raise exception 'story_mismatch' using errcode = '22023';
  end if;
  return v;
end;
$$;

create function public.create_story_playthrough(p_story_id text, p_setup jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid := (select auth.uid());
  v_narrative jsonb;
  v_state jsonb;
  v_carry jsonb := '{}'::jsonb;
  v_id uuid;
  v_row public.story_playthroughs;
  v_count integer;
begin
  if v_player is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_story_id is null or p_story_id !~ '^[a-z0-9][a-z0-9_-]{0,63}$' then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  v_narrative := private.published_narrative(p_story_id);

  perform 1 from public.story_playthroughs where player_id = v_player and story_id = p_story_id for update;
  select count(*) into v_count from public.story_playthroughs where player_id = v_player;
  if v_count >= 200 then
    raise exception 'too_many_playthroughs' using errcode = '54000';
  end if;
  select count(*) into v_count from public.story_playthroughs where player_id = v_player and story_id = p_story_id;
  if v_count >= 50 then
    raise exception 'too_many_playthroughs' using errcode = '54000';
  end if;

  update public.story_playthroughs
    set status = 'archived', revision = revision + 1, updated_at = now(), saved_at = now()
    where player_id = v_player and story_id = p_story_id and status = 'active';

  if jsonb_typeof(p_setup) = 'object' and coalesce(p_setup ->> 'playerName', '') <> '' then
    v_carry := jsonb_build_object('playerName', left(btrim(p_setup ->> 'playerName'), 40));
  end if;
  v_state := private.start_chapter_state(v_narrative, (v_narrative -> 'chapters' -> 0) ->> 'chapterId', v_carry);

  insert into public.story_playthroughs (player_id, story_id, status)
  values (v_player, p_story_id, 'active')
  returning * into v_row;
  v_id := v_row.id;
  v_row := private.persist_playthrough_state(v_id, v_state, null, null, null);
  perform private.mirror_active_progress(
    v_player, p_story_id, v_id, v_narrative, v_state, v_row.completed_chapter_ids
  );
  return jsonb_build_object('status', 'created') || private.playthrough_snapshot(v_id);
end;
$$;

create function public.apply_playthrough_choice(p_playthrough_id uuid, p_choice_id text, p_write_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
  v_narrative jsonb;
  v_state jsonb;
  v_result jsonb;
begin
  v_row := private.require_own_playthrough(p_playthrough_id, true);
  if p_write_id is not null and v_row.last_write_id is not distinct from p_write_id then
    return jsonb_build_object('status', 'applied') || private.playthrough_snapshot(v_row.id);
  end if;
  if v_row.status is distinct from 'active' then
    return jsonb_build_object('status', 'rejected', 'reason', 'archived') || private.playthrough_snapshot(v_row.id);
  end if;
  if p_choice_id is null or char_length(p_choice_id) < 1 or char_length(p_choice_id) > 128 then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  v_narrative := private.published_narrative(v_row.story_id);
  v_state := private.load_playthrough_state(v_row.id);
  v_result := private.choose_in_state(v_narrative, v_state, p_choice_id);
  if v_result is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'illegal_choice') || private.playthrough_snapshot(v_row.id);
  end if;
  v_row := private.persist_playthrough_state(
    v_row.id, v_result -> 'state', v_result -> 'choice', v_result -> 'effects', p_write_id
  );
  perform private.mirror_active_progress(
    v_row.player_id, v_row.story_id, v_row.id, v_narrative, v_result -> 'state', v_row.completed_chapter_ids
  );
  return jsonb_build_object('status', 'applied') || private.playthrough_snapshot(v_row.id);
end;
$$;

create function public.advance_playthrough(p_playthrough_id uuid, p_write_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
  v_narrative jsonb;
  v_state jsonb;
  v_next jsonb;
begin
  v_row := private.require_own_playthrough(p_playthrough_id, true);
  if p_write_id is not null and v_row.last_write_id is not distinct from p_write_id then
    return jsonb_build_object('status', 'advanced') || private.playthrough_snapshot(v_row.id);
  end if;
  if v_row.status is distinct from 'active' then
    return jsonb_build_object('status', 'rejected', 'reason', 'archived') || private.playthrough_snapshot(v_row.id);
  end if;
  v_narrative := private.published_narrative(v_row.story_id);
  v_state := private.load_playthrough_state(v_row.id);
  v_next := private.advance_in_state(v_narrative, v_state);
  if v_next = v_state then
    return jsonb_build_object('status', 'rejected', 'reason', 'illegal_advance') || private.playthrough_snapshot(v_row.id);
  end if;
  v_row := private.persist_playthrough_state(v_row.id, v_next, null, null, p_write_id);
  perform private.mirror_active_progress(
    v_row.player_id, v_row.story_id, v_row.id, v_narrative, v_next, v_row.completed_chapter_ids
  );
  return jsonb_build_object('status', 'advanced') || private.playthrough_snapshot(v_row.id);
end;
$$;

create function public.continue_playthrough(p_playthrough_id uuid, p_write_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.story_playthroughs;
  v_narrative jsonb;
  v_state jsonb;
  v_next_id text;
  v_index integer;
  v_next jsonb;
begin
  v_row := private.require_own_playthrough(p_playthrough_id, true);
  if p_write_id is not null and v_row.last_write_id is not distinct from p_write_id then
    return jsonb_build_object('status', 'continued') || private.playthrough_snapshot(v_row.id);
  end if;
  if v_row.status is distinct from 'active' then
    return jsonb_build_object('status', 'rejected', 'reason', 'archived') || private.playthrough_snapshot(v_row.id);
  end if;
  v_narrative := private.published_narrative(v_row.story_id);
  v_state := private.load_playthrough_state(v_row.id);
  if v_state ->> 'status' is distinct from 'chapter_end' then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_chapter_end') || private.playthrough_snapshot(v_row.id);
  end if;
  select c.ord - 1 into v_index
  from jsonb_array_elements(v_narrative -> 'chapters') with ordinality as c(value, ord)
  where c.value ->> 'chapterId' = v_state ->> 'chapterId';
  v_next_id := v_narrative -> 'chapters' -> (v_index + 1) ->> 'chapterId';
  if v_next_id is null then
    return jsonb_build_object('status', 'rejected', 'reason', 'no_next_chapter') || private.playthrough_snapshot(v_row.id);
  end if;
  v_next := private.start_chapter_state(v_narrative, v_next_id, private.extract_carry(v_state));
  v_row := private.persist_playthrough_state(v_row.id, v_next, null, null, p_write_id);
  perform private.mirror_active_progress(
    v_row.player_id, v_row.story_id, v_row.id, v_narrative, v_next, v_row.completed_chapter_ids
  );
  return jsonb_build_object('status', 'continued') || private.playthrough_snapshot(v_row.id);
end;
$$;

revoke all on function private.jsonb_unique_text(jsonb, text) from public, anon, authenticated;
revoke all on function private.clamp_num(numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function private.in_range(numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function private.find_by_id(jsonb, text) from public, anon, authenticated;
revoke all on function private.narrative_chapter(jsonb, text) from public, anon, authenticated;
revoke all on function private.narrative_scene(jsonb, text) from public, anon, authenticated;
revoke all on function private.narrative_node(jsonb, text) from public, anon, authenticated;
revoke all on function private.resolve_rel_stat(jsonb, text) from public, anon, authenticated;
revoke all on function private.is_on_stage(jsonb, text) from public, anon, authenticated;
revoke all on function private.is_scene_accessible(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.read_variable(jsonb, jsonb, text, text) from public, anon, authenticated;
revoke all on function private.evaluate_condition(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.meets_conditions(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.apply_effects(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.reach_ending(jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function private.settle_state(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.choice_availability(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.enter_target(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function private.initial_consequences(jsonb) from public, anon, authenticated;
revoke all on function private.start_chapter_state(jsonb, text, jsonb) from public, anon, authenticated;
revoke all on function private.choose_in_state(jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function private.advance_in_state(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.extract_carry(jsonb) from public, anon, authenticated;
revoke all on function private.load_playthrough_state(uuid) from public, anon, authenticated;
revoke all on function private.persist_playthrough_state(uuid, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated;
revoke all on function private.checkpoint_from_state(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.mirror_active_progress(uuid, text, uuid, jsonb, jsonb, text[]) from public, anon, authenticated;
revoke all on function private.playthrough_snapshot(uuid) from public, anon, authenticated;
revoke all on function private.require_own_playthrough(uuid, boolean) from public, anon, authenticated;
revoke all on function private.published_narrative(text) from public, anon, authenticated;

revoke all on function public.create_story_playthrough(text, jsonb) from public, anon;
revoke all on function public.apply_playthrough_choice(uuid, text, uuid) from public, anon;
revoke all on function public.advance_playthrough(uuid, uuid) from public, anon;
revoke all on function public.continue_playthrough(uuid, uuid) from public, anon;
grant execute on function public.create_story_playthrough(text, jsonb) to authenticated;
grant execute on function public.apply_playthrough_choice(uuid, text, uuid) to authenticated;
grant execute on function public.advance_playthrough(uuid, uuid) to authenticated;
grant execute on function public.continue_playthrough(uuid, uuid) to authenticated;
