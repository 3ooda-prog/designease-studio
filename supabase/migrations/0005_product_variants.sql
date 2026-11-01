-- one product per series and format; colours and styles (plain, decor, trims) live inside it
alter table public.products add column series text, add column format text, add column variants jsonb not null default '[]'::jsonb;
comment on column public.products.variants is 'Array of {key, colour, style, hex, hex_source (photo|catalogue|name), codes[], face, sample, sample_tiles [across, down], rooms[]}. face = one tile close-up, sample = several tiles laid, rooms = scenes.';
