-- Profils joueurs. Un profil est créé par la base pour chaque utilisateur
-- Supabase Auth, y compris les comptes invités (connexion anonyme).

-- Schéma non exposé par la Data API, réservé aux fonctions internes.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Joueur',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length
    check (char_length(display_name) between 2 and 40 and display_name = btrim(display_name))
);

comment on table public.profiles is 'Profil d''un joueur, lisible et modifiable uniquement par son propriétaire.';

-- Nettoie le nom fourni à l'inscription : une valeur invalide ne doit jamais bloquer la création du compte.
create function private.initial_display_name(meta jsonb, anonymous boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when char_length(cleaned) >= 2 then cleaned
    when anonymous then 'Invité'
    else 'Joueur'
  end
  from (
    select btrim(left(btrim(regexp_replace(coalesce(meta ->> 'display_name', ''), '[[:cntrl:]]', '', 'g')), 40)) as cleaned
  ) s;
$$;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, private.initial_display_name(new.raw_user_meta_data, coalesce(new.is_anonymous, false)))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.touch_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch
  before update on public.profiles
  for each row execute function private.touch_profile();

revoke all on function private.initial_display_name(jsonb, boolean) from public, anon, authenticated;
revoke all on function private.handle_new_user() from public, anon, authenticated;
revoke all on function private.touch_profile() from public, anon, authenticated;

-- Comptes créés avant cette migration.
insert into public.profiles (id, display_name)
select u.id, private.initial_display_name(u.raw_user_meta_data, coalesce(u.is_anonymous, false))
from auth.users u
on conflict (id) do nothing;

-- Droits : lecture et modification du seul nom affiché. Création et suppression restent côté serveur.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
