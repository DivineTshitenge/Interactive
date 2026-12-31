-- Looks déjà composés et illustration de base du dressing.
-- Les articles en calques restent dans wardrobe_items. Aucune donnée existante n'est modifiée.

create table public.wardrobe_looks (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  asset text not null check (char_length(asset) between 1 and 300),
  archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wardrobe_settings (
  id text primary key check (id = 'base'),
  base_asset text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.wardrobe_settings (id, base_asset) values ('base', 'looks/base.png');

revoke all on table public.wardrobe_looks, public.wardrobe_settings from public, anon, authenticated;
grant select on table public.wardrobe_looks, public.wardrobe_settings to anon, authenticated;
grant insert, update on table public.wardrobe_looks, public.wardrobe_settings to authenticated;
grant select, insert, update, delete on table public.wardrobe_looks, public.wardrobe_settings to service_role;

alter table public.wardrobe_looks enable row level security;
alter table public.wardrobe_settings enable row level security;

create policy "wardrobe_looks_public_select" on public.wardrobe_looks
  for select to anon, authenticated using (true);
create policy "wardrobe_looks_admin_insert" on public.wardrobe_looks
  for insert to authenticated with check ((select private.is_admin()));
create policy "wardrobe_looks_admin_update" on public.wardrobe_looks
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "wardrobe_settings_public_select" on public.wardrobe_settings
  for select to anon, authenticated using (true);
create policy "wardrobe_settings_admin_update" on public.wardrobe_settings
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "wardrobe_settings_admin_insert" on public.wardrobe_settings
  for insert to authenticated with check ((select private.is_admin()));

create function private.touch_wardrobe_look()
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
create trigger wardrobe_looks_touch before insert or update on public.wardrobe_looks
  for each row execute function private.touch_wardrobe_look();
revoke all on function private.touch_wardrobe_look() from public, anon, authenticated;
