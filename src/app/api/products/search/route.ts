import { createClient } from "@/lib/supabase/server";
import { CAT_FIELDS, catRows, type Product } from "@/lib/project";
import type { Variant } from "@/lib/variants";

// The finishes plan's marketplace search: matching products as the plan's catalogue rows, one per colour,
// with the product ids each row saves under.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const use = url.searchParams.get("use");
  if (!q) return Response.json({ rows: [], productIds: {} });
  const { data, error } = await supabase.rpc("search_products", { q, use_: use && ["floor", "wall", "clad"].includes(use) ? use : null, lim: 60 }).select(CAT_FIELDS);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const products = (data ?? []) as unknown as Product[];
  const rows = products.flatMap(catRows);
  const productIds = Object.fromEntries(products.flatMap((p) => [[p.serial_id, p.id], ...((p.variants ?? []) as Variant[]).map((v) => [`${p.serial_id}~${v.key}`, p.id])]));
  return Response.json({ rows, productIds });
}
