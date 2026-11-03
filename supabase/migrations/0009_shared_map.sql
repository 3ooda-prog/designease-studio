-- One growing map of Bahrain shared by every project: buildings and roads read from OpenStreetMap, plus buildings
-- the studio adds itself (traced from a screenshot or drawn by hand) where the public map has none. Areas already
-- read are remembered by tile, so a nearby project reuses them instead of asking the map servers again.
create table map_buildings (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('osm', 'traced', 'drawn')),
  osm_id bigint unique,
  name text, kind text not null default 'building',
  levels numeric, height numeric not null, estimated boolean not null default true,
  outline jsonb not null,                 -- [[lat, lng], ...]
  min_lat double precision not null, max_lat double precision not null,
  min_lng double precision not null, max_lng double precision not null,
  added_by uuid references auth.users on delete set null default auth.uid(),
  project_id uuid references projects on delete set null,
  note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index map_buildings_box on map_buildings (min_lat, max_lat, min_lng, max_lng);

create table map_roads (
  osm_id bigint primary key,
  name text, kind text not null, width numeric not null,
  line jsonb not null,                    -- [[lat, lng], ...]
  min_lat double precision not null, max_lat double precision not null,
  min_lng double precision not null, max_lng double precision not null,
  updated_at timestamptz not null default now()
);
create index map_roads_box on map_roads (min_lat, max_lat, min_lng, max_lng);

-- zoom-16 web map tiles (about 550 m across in Bahrain) already read from OpenStreetMap
create table map_tiles (
  z smallint not null, x integer not null, y integer not null,
  fetched_at timestamptz not null default now(),
  primary key (z, x, y)
);

alter table map_buildings enable row level security;
alter table map_roads enable row level security;
alter table map_tiles enable row level security;

-- the map is shared reference data: anyone signed in reads it; studio staff (not clients) add to it, and studio
-- additions are changed or removed by whoever added them, or an admin
create policy map_buildings_read on map_buildings for select to authenticated using (true);
create policy map_buildings_add on map_buildings for insert to authenticated with check (private.my_role()::text <> 'client' and (source = 'osm' or added_by = auth.uid()));
create policy map_buildings_edit on map_buildings for update to authenticated using (private.my_role()::text <> 'client' and (source = 'osm' or added_by = auth.uid() or private.is_admin()));
create policy map_buildings_remove on map_buildings for delete to authenticated using (source <> 'osm' and (added_by = auth.uid() or private.is_admin()));
create policy map_roads_read on map_roads for select to authenticated using (true);
create policy map_roads_add on map_roads for insert to authenticated with check (private.my_role()::text <> 'client');
create policy map_roads_edit on map_roads for update to authenticated using (private.my_role()::text <> 'client');
create policy map_tiles_read on map_tiles for select to authenticated using (true);
create policy map_tiles_add on map_tiles for insert to authenticated with check (private.my_role()::text <> 'client');
create policy map_tiles_edit on map_tiles for update to authenticated using (private.my_role()::text <> 'client');
