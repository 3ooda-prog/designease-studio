-- what Claude read from each uploaded document, so project facts can be traced back to their source
alter table public.documents add column extracted jsonb, add column read_at timestamptz, add column read_error text;
