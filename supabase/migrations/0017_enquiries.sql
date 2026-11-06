-- Enquiries from the public landing page: homeowners asking for a consultation,
-- studios asking to join, suppliers asking to list their catalogues.
-- Anyone may send one; only admins can read or work through them.
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('homeowner', 'studio', 'supplier')),
  name text not null check (char_length(name) between 2 and 120),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  company text check (company is null or char_length(company) <= 160),
  area text check (area is null or char_length(area) <= 160),
  message text check (message is null or char_length(message) <= 2000),
  handled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint enquiries_contact check (phone is not null or email is not null)
);

alter table public.enquiries enable row level security;

drop policy if exists enquiries_insert on public.enquiries;
create policy enquiries_insert on public.enquiries for insert to anon, authenticated
  with check (handled = false);
drop policy if exists enquiries_admin on public.enquiries;
create policy enquiries_admin on public.enquiries for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

grant insert on public.enquiries to anon, authenticated;
grant select, update, delete on public.enquiries to authenticated;
