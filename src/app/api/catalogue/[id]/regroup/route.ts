import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { REGROUP_SCHEMA, REGROUP_SYSTEM, applyPlan, regroupContent, type Plan, type RegroupRow } from "@/lib/regroup";

export const maxDuration = 300;

// Folds a catalogue's one-row-per-colour products into products with colour variants, using the admin's session.
export async function POST(_req: Request, ctx: RouteContext<"/api/catalogue/[id]/regroup">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
  if (profile?.role !== "admin") return Response.json({ error: "Admins only." }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet." }, { status: 503 });

  const { data: rows, error } = await supabase.from("products")
    .select("id, serial_id, name, description, material_type, finish, size_options, images, color_variants, render, variants")
    .eq("catalogue_id", id).order("serial_id");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!rows?.length) return Response.json({ error: "This catalogue has no published products." }, { status: 404 });

  let plan: Plan;
  try {
    const msg = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 64000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema: REGROUP_SCHEMA } },
      system: REGROUP_SYSTEM, messages: [{ role: "user", content: regroupContent(rows as RegroupRow[]) }],
    }).finalMessage();
    if (msg.stop_reason !== "end_turn") return Response.json({ error: `Claude stopped early (${msg.stop_reason}). Try again.` }, { status: 502 });
    plan = JSON.parse(msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
  } catch (e) {
    if (e instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${e.status}: ${e.message}` }, { status: 502 });
    throw e;
  }

  const { updates, remove, untouched } = applyPlan(rows as RegroupRow[], plan);
  for (const u of updates) {
    const { error: ue } = await supabase.from("products").update(u.patch).eq("id", u.id);
    if (ue) return Response.json({ error: `Stopped while updating: ${ue.message}` }, { status: 500 });
  }
  if (remove.length) {
    const { error: de } = await supabase.from("products").delete().in("id", remove);
    if (de) return Response.json({ error: `Updated the products but couldn't remove the old colour rows: ${de.message}` }, { status: 500 });
  }
  await supabase.from("catalogues").update({ row_count: rows.length - remove.length }).eq("id", id);
  return Response.json({ before: rows.length, after: rows.length - remove.length, untouched, notes: plan.notes,
    products: plan.products.map((p) => ({ name: p.name, colours: [...new Set(p.variants.map((v) => v.colour))].length, variants: p.variants.length })) });
}
