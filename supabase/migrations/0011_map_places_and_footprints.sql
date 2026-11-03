-- Places around a site (mosques, schools, clinics, cafés, shops…) read from OpenStreetMap into the shared map, and
-- open building footprints (Microsoft Global ML Building Footprints) for areas OpenStreetMap hasn't mapped.

create table map_places (
  osm_id text primary key,                -- 'node/123' or 'way/456'
  name text, kind text not null,          -- kind: mosque, school, clinic, cafe, grocery, bakery, salon, shop, …
  grp text not null,                      -- amenity, shop, leisure, office or tourism
  lat double precision not null, lng double precision not null,
  updated_at timestamptz not null default now()
);
create index map_places_at on map_places (lat, lng);
alter table map_places enable row level security;
create policy map_places_read on map_places for select to authenticated using (true);
create policy map_places_add on map_places for insert to authenticated with check (private.my_role()::text <> 'client');
create policy map_places_edit on map_places for update to authenticated using (private.my_role()::text <> 'client');

-- tiles whose places have been read (separately from buildings and roads, over a wider circle)
alter table map_tiles add column places_fetched_at timestamptz;

-- footprints from the open machine-learning dataset; ext_id keeps a re-import from duplicating them
alter table map_buildings drop constraint map_buildings_source_check;
alter table map_buildings add constraint map_buildings_source_check check (source in ('osm', 'traced', 'drawn', 'ml'));
alter table map_buildings add column ext_id text unique;
-- the overlap check below looks only at mapped (non-footprint) buildings, so it stays quick as footprints pile up
create index map_buildings_mapped_box on map_buildings (min_lat, max_lat, min_lng, max_lng) where source <> 'ml';

-- One-off bulk import (scripts/import-ml-buildings.mjs): allowed only with a short-lived token the studio puts in
-- private.import_tokens, or the service role. Footprints that overlap an OpenStreetMap or studio building are skipped.
create table private.import_tokens (token text primary key, expires_at timestamptz not null);

create function public.import_ml_buildings(token text, rows jsonb) returns integer
language plpgsql security definer set search_path = public, private as $$
declare n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not exists (select 1 from private.import_tokens t where t.token = import_ml_buildings.token and t.expires_at > now()) then
    raise exception 'not allowed';
  end if;
  insert into map_buildings (source, ext_id, kind, levels, height, estimated, outline, min_lat, max_lat, min_lng, max_lng, added_by, note)
  select 'ml', r.ext_id, 'building', null, r.height, true, r.outline, r.min_lat, r.max_lat, r.min_lng, r.max_lng, null, 'Microsoft Global ML Building Footprints (ODbL)'
  from jsonb_to_recordset(rows) as r(ext_id text, height numeric, outline jsonb, min_lat float8, max_lat float8, min_lng float8, max_lng float8)
  where not exists (
    select 1 from map_buildings m
    where m.source <> 'ml' and m.min_lat < r.max_lat and m.max_lat > r.min_lat and m.min_lng < r.max_lng and m.max_lng > r.min_lng
      -- boxes sharing more than a third of the smaller one count as the same building
      and (least(m.max_lat, r.max_lat) - greatest(m.min_lat, r.min_lat)) * (least(m.max_lng, r.max_lng) - greatest(m.min_lng, r.min_lng))
          > 0.33 * least((m.max_lat - m.min_lat) * (m.max_lng - m.min_lng), (r.max_lat - r.min_lat) * (r.max_lng - r.min_lng))
  )
  on conflict (ext_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.import_ml_buildings(text, jsonb) from public;
grant execute on function public.import_ml_buildings(text, jsonb) to anon, authenticated, service_role;
