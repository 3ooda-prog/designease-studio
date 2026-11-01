alter table public.projects
  add column built_pct numeric not null default 0,
  add column audits_done int not null default 0,
  add column audits_quota int not null default 0,
  add column start_date date,
  add column duration_weeks int;

update public.projects set built_pct = 38, audits_done = 1, audits_quota = 2, start_date = date '2026-07-28', duration_weeks = 52 where slug = 'janabiyah';

alter table public.selections drop constraint selections_surface_check;
alter table public.selections add constraint selections_surface_check check (surface in ('floor', 'wall', 'paint', 'feat', 'featSide'));
alter table public.selections add column value text;
