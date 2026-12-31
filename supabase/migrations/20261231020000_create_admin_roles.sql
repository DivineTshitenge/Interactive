-- Rôles d'administration du Studio.
-- Aucun client ne peut attribuer un rôle : l'attribution se fait dans le SQL Editor
-- ou avec la clé secrète, côté serveur.
--   insert into public.user_roles (user_id, role)
--   select id, 'admin' from auth.users where email = 'vous@exemple.com';

create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin')),
  granted_at timestamptz not null default now()
);

comment on table public.user_roles is 'Rôles privilégiés. Attribués uniquement côté serveur.';

revoke all on table public.user_roles from public, anon, authenticated;
grant select on table public.user_roles to authenticated;
grant select, insert, update, delete on table public.user_roles to service_role;

alter table public.user_roles enable row level security;

create policy "user_roles_select_own" on public.user_roles
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- Source unique de l'autorisation. Un compte invité ne peut jamais être administrateur.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles r
    join auth.users u on u.id = r.user_id
    where r.user_id = (select auth.uid())
      and r.role = 'admin'
      and not coalesce(u.is_anonymous, false)
  );
$$;

create function private.assert_admin()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

revoke all on function private.is_admin() from public, anon, authenticated;
revoke all on function private.assert_admin() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.assert_admin() to authenticated;

-- Permet à l'interface de connaître la décision du serveur.
create function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select private.is_admin(); $$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
