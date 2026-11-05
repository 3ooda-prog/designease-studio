-- A marketplace of thousands of products: pages load a varied starter set and search the rest, instead of
-- reading every product. Both run as the caller, so the products table's own access rules apply.

-- Every word must match somewhere: name, code, brand, material, colour family, colour names and codes in the
-- variants, the description (supplier codes and EANs live there) or a supplier that stocks it.
create or replace function search_products(q text, use_ text default null, lim int default 60)
returns setof products language sql stable as $$
  select p.* from products p
  where p.is_published and p.category <> 'paint'
    and (use_ is null or use_ = any(p.uses))
    and coalesce(trim(q), '') <> ''
    and not exists (
      select 1 from unnest(regexp_split_to_array(trim(q), '\s+')) w
      where not (
        p.name ilike '%' || w || '%' or p.serial_id ilike '%' || w || '%' or coalesce(p.brand, '') ilike '%' || w || '%'
        or coalesce(p.material_type, '') ilike '%' || w || '%' or coalesce(p.colour_family, '') ilike '%' || w || '%'
        or p.variants::text ilike '%' || w || '%' or coalesce(p.description, '') ilike '%' || w || '%'
        or exists (select 1 from product_suppliers ps join suppliers s on s.id = ps.supplier_id where ps.product_id = p.id and s.name ilike '%' || w || '%')
      ))
  order by (p.name ilike trim(q) || '%') desc,
    (cardinality(p.images) > 0 or jsonb_path_exists(p.variants, '$[*] ? (@.face != null || @.sample != null)')) desc,
    p.name
  limit least(greatest(lim, 1), 200)
$$;

-- A starter set that shows the range: a few from every catalogue, colour family and material, products with
-- a photo of the tile first.
create or replace function starter_products(lim int default 150)
returns setof products language sql stable as $$
  select (t.p).* from (
    select p, row_number() over (
      partition by coalesce(p.catalogue_id::text, 'none'), coalesce(p.colour_family, ''), coalesce(p.material_type, '')
      order by (jsonb_path_exists(p.variants, '$[*] ? (@.face != null || @.sample != null)') or exists (select 1 from unnest(p.images) i where i ~* '-(face|sample|surface)')) desc, p.serial_id
    ) rn
    from products p where p.is_published and p.category <> 'paint'
  ) t
  order by t.rn, (t.p).serial_id
  limit least(greatest(lim, 1), 500)
$$;
