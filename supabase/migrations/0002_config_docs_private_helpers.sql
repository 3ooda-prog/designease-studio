-- Reference lists (stages, phases, document needs, paints) shared by the app
create table public.app_config (key text primary key, value jsonb not null);
alter table public.app_config enable row level security;
create policy app_config_read on public.app_config for select to anon, authenticated using (true);
create policy app_config_admin on public.app_config for all to authenticated using (is_admin()) with check (is_admin());

-- document rows carry the prototype's display data
alter table public.documents add column src text, add column meta text, add column facts jsonb,
  add column has_sheets boolean not null default false, add column action text;

-- role helpers live outside the API schema so they cannot be called over REST
create schema if not exists private;
grant usage on schema private to anon, authenticated;
alter function public.my_role() set schema private;
alter function public.is_admin() set schema private;
alter function public.can_see_project(uuid) set schema private;
alter function public.can_edit_project(uuid) set schema private;
alter function public.handle_new_user() set schema private;

create or replace function private.can_see_project(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select private.is_admin()
     or exists (select 1 from projects pr join profiles pf on pf.studio_id = pr.studio_id
                where pr.id = p and pf.id = auth.uid() and pf.role = 'designer')
     or exists (select 1 from project_members m where m.project_id = p and m.user_id = auth.uid()) $$;

create or replace function private.can_edit_project(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select private.is_admin()
     or exists (select 1 from projects pr join profiles pf on pf.studio_id = pr.studio_id
                where pr.id = p and pf.id = auth.uid() and pf.role = 'designer') $$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- Seed data (Layla Studio, Al Janabiyah, Hussain pool house, Saar and Hamala samples,
-- 30 catalogue items, 8 paints) was loaded on 2026-11-02 from reference/migration-v1.html.
