-- What one sellable item of a product is, and how it is laid (see src/lib/layout.ts).
alter table public.products add column if not exists layout jsonb;
comment on column public.products.layout is 'What one sellable item is (tile, mesh sheet, trim, brick, slab), its shape, item and piece sizes, the pattern fixed on a sheet, laying patterns for single pieces, handedness, trim kind.';
