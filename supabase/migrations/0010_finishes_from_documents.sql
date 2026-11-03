-- Finishes read from design packs are applied to the finishes plan by themselves.
-- A selection remembers where it came from, so a later document never replaces a choice a person made after it.
alter table public.selections
  add column if not exists source text not null default 'hand' check (source in ('hand', 'doc')),
  add column if not exists source_doc uuid references public.documents(id) on delete set null;

-- A product a design pack specifies that the marketplace doesn't carry yet: kept to its project, unpublished,
-- price to be confirmed. Together they are the project's sourcing list.
alter table public.products
  add column if not exists project_id uuid references public.projects(id) on delete cascade,
  add column if not exists source_doc uuid references public.documents(id) on delete set null,
  add column if not exists supplier_code text;
create index if not exists products_project_id_idx on public.products(project_id) where project_id is not null;

drop policy if exists products_project_read on public.products;
create policy products_project_read on public.products for select to authenticated
  using (project_id is not null and private.can_see_project(project_id));
drop policy if exists products_project_write on public.products;
create policy products_project_write on public.products for all to authenticated
  using (project_id is not null and private.can_edit_project(project_id))
  with check (project_id is not null and is_published = false and private.can_edit_project(project_id));
