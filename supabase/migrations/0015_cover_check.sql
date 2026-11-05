-- When Claude last confirmed a product's cover is the tile itself, and what it changed, so the check runs once.
alter table products add column if not exists cover_checked_at timestamptz;
alter table products add column if not exists cover_note text;
