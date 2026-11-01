-- DesignEase Studio: initial schema
-- Studio side (projects, phases, documents, 3D site model, finishes) and
-- marketplace side (catalogues, products, suppliers, price provisions).

create extension if not exists pgcrypto;

-- ============ enums ============
create type user_role as enum ('admin', 'designer', 'client', 'supplier');
create type layer_kind as enum ('plot', 'zone', 'floors', 'levels', 'openings', 'rooms', 'landscape');
create type layer_status as enum ('confirmed', 'traced', 'estimated', 'missing');
create type doc_status as enum ('have', 'later', 'missing', 'pending', 'example');
create type milestone_status as enum ('pending', 'held', 'released');
create type price_status as enum ('confirmed', 'estimated', 'tbc');
create type price_source as enum ('catalogue', 'supplier', 'matrix', 'manual');
create type catalogue_status as enum ('draft', 'reviewing', 'published', 'archived');
create type ingest_status as enum ('pending', 'approved', 'rejected', 'published');
create type product_category as enum ('tile', 'stone', 'timber', 'paint', 'cladding', 'sanitary', 'other');

-- ============ people ============
create table studios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  role user_role not null default 'designer',
  studio_id uuid references studios on delete set null,
  created_at timestamptz not null default now()
);

create table clients (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references studios on delete cascade,
  name text not null,
  contact text,
  user_id uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

-- ============ projects ============
create table projects (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references studios on delete cascade,
  slug text not null,
  code text,                         -- e.g. DE-26-0142
  name text not null,
  client_id uuid references clients on delete set null,
  building_type text not null default 'Villa',
  area text,
  block text,
  place text,
  parcel text,
  land_class text,
  plot_area numeric,
  phase smallint not null default 0 check (phase between 0 and 8),
  stage_now smallint not null default 0 check (stage_now between 0 and 5),
  model_mode text not null default 'Not yet',   -- Full model | Land only | Not yet
  model_published boolean not null default false,
  is_sample boolean not null default false,
  site jsonb not null default '{}'::jsonb,  -- plot, edges, levels, floors, openings, balconies, landscape, neighbours
  plan jsonb not null default '{}'::jsonb,  -- rooms per floor for the finishes plan
  note_3d text,
  waste numeric not null default 0.10,
  created_at timestamptz not null default now(),
  unique (studio_id, slug)
);

-- confidence per layer of the site model (3D_plan_dependencies)
create table project_layers (
  project_id uuid not null references projects on delete cascade,
  layer layer_kind not null,
  status layer_status not null default 'missing',
  source text,
  note text,
  updated_at timestamptz not null default now(),
  primary key (project_id, layer)
);

create table project_members (
  project_id uuid not null references projects on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role user_role not null default 'client',
  primary key (project_id, user_id)
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  phase smallint not null check (phase between 0 and 8),
  need_key text,                     -- deed, survey, arch, permit ...
  title text not null,
  ref text,
  sheet_code text,                   -- A-01 ...
  status doc_status not null default 'pending',
  storage_path text,
  created_at timestamptz not null default now()
);

create table milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  stage smallint not null,
  name text not null,
  amount_bhd numeric,
  status milestone_status not null default 'pending',
  note text,
  due_on date
);

create table needs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  title text not null,
  detail text,
  waiting boolean not null default false,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create table moodboards (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  version int not null,
  data jsonb not null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

-- ============ marketplace ============
create table manufacturers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country text,
  website text,
  created_at timestamptz not null default now()
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country text,
  contact_name text,
  email text,
  phone text,
  account_user_id uuid references auth.users on delete set null,  -- future supplier portal
  notes text,
  created_at timestamptz not null default now()
);

create table catalogues (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  brand text,
  collection text,
  year int,
  category product_category not null default 'tile',
  manufacturer_id uuid references manufacturers on delete set null,
  source_pdf_path text,
  csv_path text,
  images_zip_path text,
  status catalogue_status not null default 'draft',
  row_count int not null default 0,
  report text,
  uploaded_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table catalogue_suppliers (
  catalogue_id uuid not null references catalogues on delete cascade,
  supplier_id uuid not null references suppliers on delete cascade,
  primary key (catalogue_id, supplier_id)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  serial_id text unique not null,    -- TIL-027
  catalogue_id uuid references catalogues on delete set null,
  category product_category not null default 'tile',
  name text not null,
  description text,
  material_type text,
  finish text[] not null default '{}',
  tier text,
  thickness_mm numeric[] not null default '{}',
  slip_rating text,
  edge_rating text,
  price numeric,                     -- per price_unit, BHD
  price_unit text not null default 'sqm',
  price_status price_status not null default 'tbc',
  price_source price_source,
  currency text not null default 'BHD',
  availability text,
  stock_sqm numeric,
  lead_time_weeks numeric,
  moq_sqm numeric,
  origin text,
  brand text,
  country_of_origin text,
  packaging text,
  color_variants jsonb not null default '[]'::jsonb,
  images text[] not null default '{}',
  certifications text[] not null default '{}',
  sustainability_tags text[] not null default '{}',
  size_options text[] not null default '{}',
  colour_family text,                -- White, Beige, Grey ... for filters
  uses text[] not null default '{}', -- floor, wall, clad, paint
  anti_slip boolean not null default false,
  render jsonb not null default '{}'::jsonb,  -- kind, base, vein, veinCol, tw, th, rough for 2D/3D
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_published_idx on products (is_published, category);

create table product_suppliers (
  product_id uuid not null references products on delete cascade,
  supplier_id uuid not null references suppliers on delete cascade,
  supplier_code text,
  price numeric,
  price_status price_status not null default 'tbc',
  stock_qty numeric,
  stock_updated_at timestamptz,
  lead_time_weeks numeric,
  primary key (product_id, supplier_id)
);

-- origin-based estimate matrix: provision only, switched off until rules are agreed
create table price_matrix (
  id uuid primary key default gen_random_uuid(),
  category product_category not null default 'tile',
  material_type text not null,
  origin_country text not null,
  tier text,
  price_unit text not null default 'sqm',
  low_bhd numeric,
  typical_bhd numeric,
  high_bhd numeric,
  active boolean not null default false,
  notes text,
  unique (category, material_type, origin_country, tier)
);

-- staging rows from an uploaded bulk CSV, reviewed before publishing
create table ingest_rows (
  id uuid primary key default gen_random_uuid(),
  catalogue_id uuid not null references catalogues on delete cascade,
  row_index int not null,
  raw jsonb not null,
  mapped jsonb not null default '{}'::jsonb,
  issues text[] not null default '{}',
  status ingest_status not null default 'pending',
  product_id uuid references products on delete set null,
  unique (catalogue_id, row_index)
);

-- ============ selections and quotes ============
create table selections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  zone_id text not null,             -- G-living
  surface text not null check (surface in ('floor', 'wall', 'paint', 'feat')),
  product_id uuid references products on delete set null,
  paint_hex text,
  feat_side text,
  updated_at timestamptz not null default now(),
  unique (project_id, zone_id, surface)
);

create table quote_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  requested_by uuid references auth.users on delete set null,
  items jsonb not null,
  estimate_bhd numeric,
  status text not null default 'requested',
  created_at timestamptz not null default now()
);

-- ============ helpers ============
create or replace function public.my_role() returns user_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin' from profiles where id = auth.uid()), false) $$;

create or replace function public.can_see_project(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_admin()
     or exists (select 1 from projects pr join profiles pf on pf.studio_id = pr.studio_id
                where pr.id = p and pf.id = auth.uid() and pf.role = 'designer')
     or exists (select 1 from project_members m where m.project_id = p and m.user_id = auth.uid()) $$;

create or replace function public.can_edit_project(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_admin()
     or exists (select 1 from projects pr join profiles pf on pf.studio_id = pr.studio_id
                where pr.id = p and pf.id = auth.uid() and pf.role = 'designer') $$;

-- new auth users get a profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  insert into profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ row level security ============
alter table studios enable row level security;
alter table profiles enable row level security;
alter table clients enable row level security;
alter table projects enable row level security;
alter table project_layers enable row level security;
alter table project_members enable row level security;
alter table documents enable row level security;
alter table milestones enable row level security;
alter table needs enable row level security;
alter table moodboards enable row level security;
alter table manufacturers enable row level security;
alter table suppliers enable row level security;
alter table catalogues enable row level security;
alter table catalogue_suppliers enable row level security;
alter table products enable row level security;
alter table product_suppliers enable row level security;
alter table price_matrix enable row level security;
alter table ingest_rows enable row level security;
alter table selections enable row level security;
alter table quote_requests enable row level security;

create policy studios_read on studios for select to authenticated
  using (is_admin() or id = (select studio_id from profiles where id = auth.uid()));
create policy studios_admin on studios for all to authenticated using (is_admin()) with check (is_admin());

create policy profiles_self on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy profiles_self_update on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));
create policy profiles_admin on profiles for all to authenticated using (is_admin()) with check (is_admin());

create policy clients_studio on clients for all to authenticated
  using (is_admin() or studio_id = (select studio_id from profiles where id = auth.uid()))
  with check (is_admin() or studio_id = (select studio_id from profiles where id = auth.uid()));

create policy projects_read on projects for select to authenticated using (can_see_project(id));
create policy projects_write on projects for insert to authenticated
  with check (is_admin() or studio_id = (select studio_id from profiles where id = auth.uid() and role = 'designer'));
create policy projects_update on projects for update to authenticated using (can_edit_project(id)) with check (can_edit_project(id));
create policy projects_delete on projects for delete to authenticated using (is_admin());

-- child tables of a project: read if you can see it, write if you can edit it
do $$ declare t text; begin
  foreach t in array array['project_layers','documents','milestones','needs','moodboards','selections','quote_requests'] loop
    execute format('create policy %1$s_read on %1$s for select to authenticated using (can_see_project(project_id))', t);
    execute format('create policy %1$s_write on %1$s for all to authenticated using (can_edit_project(project_id)) with check (can_edit_project(project_id))', t);
  end loop;
end $$;
-- clients may save their own selections, mood boards and quote requests
create policy selections_client on selections for all to authenticated
  using (exists (select 1 from project_members m where m.project_id = selections.project_id and m.user_id = auth.uid()))
  with check (exists (select 1 from project_members m where m.project_id = selections.project_id and m.user_id = auth.uid()));
create policy moodboards_client on moodboards for insert to authenticated
  with check (exists (select 1 from project_members m where m.project_id = moodboards.project_id and m.user_id = auth.uid()));
create policy quotes_client on quote_requests for insert to authenticated
  with check (exists (select 1 from project_members m where m.project_id = quote_requests.project_id and m.user_id = auth.uid()));

create policy members_read on project_members for select to authenticated using (can_see_project(project_id));
create policy members_write on project_members for all to authenticated using (can_edit_project(project_id)) with check (can_edit_project(project_id));

-- marketplace: published products are public; everything else is admin-managed
create policy products_public on products for select to anon, authenticated using (is_published or is_admin());
create policy products_admin on products for all to authenticated using (is_admin()) with check (is_admin());
create policy manufacturers_read on manufacturers for select to anon, authenticated using (true);
create policy manufacturers_admin on manufacturers for all to authenticated using (is_admin()) with check (is_admin());
create policy suppliers_read on suppliers for select to authenticated using (is_admin() or my_role() = 'designer' or account_user_id = auth.uid());
create policy suppliers_admin on suppliers for all to authenticated using (is_admin()) with check (is_admin());
create policy product_suppliers_read on product_suppliers for select to authenticated
  using (is_admin() or my_role() = 'designer' or supplier_id in (select id from suppliers where account_user_id = auth.uid()));
create policy product_suppliers_admin on product_suppliers for all to authenticated using (is_admin()) with check (is_admin());
create policy catalogues_admin on catalogues for all to authenticated using (is_admin()) with check (is_admin());
create policy catalogue_suppliers_admin on catalogue_suppliers for all to authenticated using (is_admin()) with check (is_admin());
create policy ingest_admin on ingest_rows for all to authenticated using (is_admin()) with check (is_admin());
create policy price_matrix_admin on price_matrix for all to authenticated using (is_admin()) with check (is_admin());

-- ============ storage ============
insert into storage.buckets (id, name, public) values
  ('documents', 'documents', false),
  ('catalogues', 'catalogues', false),
  ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "admin manages catalogue files" on storage.objects for all to authenticated
  using (bucket_id in ('catalogues', 'product-images') and public.is_admin())
  with check (bucket_id in ('catalogues', 'product-images') and public.is_admin());
-- documents are stored under <project_id>/...
create policy "project documents read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.can_see_project(((storage.foldername(name))[1])::uuid));
create policy "project documents write" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_edit_project(((storage.foldername(name))[1])::uuid));
