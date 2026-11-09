-- Linking an account to a studio. A new designer has no studio, and creating a
-- project (and its client) needs one, so they can now set up their own studio or
-- join an existing one with its invite code. Admins can assign anyone from Admin > People.

-- every studio gets a short invite code that its members can see and share
alter table public.studios add column if not exists join_code text;
update public.studios set join_code = upper(substr(md5(gen_random_uuid()::text), 1, 6)) where join_code is null;
alter table public.studios alter column join_code set default upper(substr(md5(gen_random_uuid()::text), 1, 6));
alter table public.studios alter column join_code set not null;
create unique index if not exists studios_join_code_key on public.studios (join_code);

-- A signed-in designer (or admin) without a studio creates one and becomes its member.
create or replace function public.create_my_studio(studio_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me profiles;
  nm text := btrim(coalesce(studio_name, ''));
  base text;
  sid uuid;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Sign in first.'; end if;
  if me.role not in ('designer', 'admin') then raise exception 'Only designers can set up a studio.'; end if;
  if me.studio_id is not null then raise exception 'Your account is already linked to a studio.'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Give the studio a name of 2 to 80 characters.'; end if;
  base := coalesce(nullif(trim(both '-' from regexp_replace(lower(nm), '[^a-z0-9]+', '-', 'g')), ''), 'studio');
  insert into studios (name, slug) values (nm, base || '-' || substr(md5(gen_random_uuid()::text), 1, 4)) returning id into sid;
  update profiles set studio_id = sid where id = me.id;
  return sid;
end $$;

-- A signed-in designer without a studio joins one with the code a member shared.
create or replace function public.join_studio(code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me profiles;
  s studios;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Sign in first.'; end if;
  if me.role not in ('designer', 'admin') then raise exception 'Only designers can join a studio.'; end if;
  if me.studio_id is not null then raise exception 'Your account is already linked to a studio.'; end if;
  select * into s from studios where join_code = upper(btrim(coalesce(code, '')));
  if s.id is null then raise exception 'No studio has that code. Check it with the person who shared it.'; end if;
  update profiles set studio_id = s.id where id = me.id;
  return s.name;
end $$;

-- Admins see every account with its email (auth.users is not readable from the app).
create or replace function public.admin_list_people()
returns table (id uuid, email text, full_name text, role user_role, studio_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not private.is_admin() then raise exception 'Admins only.'; end if;
  return query select p.id, u.email::text, p.full_name, p.role, p.studio_id, u.created_at
    from profiles p join auth.users u on u.id = p.id order by u.created_at desc;
end $$;

revoke execute on function public.create_my_studio(text) from public, anon;
revoke execute on function public.join_studio(text) from public, anon;
revoke execute on function public.admin_list_people() from public, anon;
grant execute on function public.create_my_studio(text) to authenticated;
grant execute on function public.join_studio(text) to authenticated;
grant execute on function public.admin_list_people() to authenticated;
