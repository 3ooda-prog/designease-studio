-- what kind of work the project is (it decides the document checklist, what Claude looks for and the 3D views),
-- where it is (from a maps link) and the surrounding block read from map data for the site analysis
alter table projects
  add column scope text not null default 'build' check (scope in ('build', 'renovation', 'interior')),
  add column maps_url text,
  add column location jsonb,   -- { lat, lng }
  add column context jsonb;    -- the area model: neighbouring buildings, roads, sun, analysis notes
update projects set scope = 'interior' where building_type in ('Commercial', 'Apartment fit-out');
