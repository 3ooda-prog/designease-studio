import { createClient } from "@/lib/supabase/server";
import { countryOf, zoneLabel } from "@/lib/zoning";

// Saves the discovery meeting's zoning: the blocks on the plot, which side the road is, and the plot's zoning class
// when the studio sets or corrects it (what a deed read stays on the zone layer, so the page can show both). Row-level security decides who may change the project.
const KINDS = ["building", "water", "green", "hard", "note", "zone", "counter"];
const r2 = (n: number) => Math.round(n * 100) / 100;

export type ZoningBlock = { id: string; kind: string; name: string; x: number; y: number; w: number; d: number; h: number; floors: number; shape?: string };

export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/zoning">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json()) as { blocks?: ZoningBlock[]; road?: string; notes?: string; zone?: string | null; country?: string };
  const { data: p } = await supabase.from("projects").select("site").eq("id", id).maybeSingle();
  if (!p) return Response.json({ error: "Project not found." }, { status: 404 });
  const patch: Record<string, unknown> = {};
  const site = { ...((p.site ?? {}) as Record<string, unknown>) };

  if (Array.isArray(body.blocks)) {
    const n = (v: unknown, lo: number, hi: number) => r2(Math.min(hi, Math.max(lo, Number(v) || 0)));
    const blocks = body.blocks.slice(0, 120).filter((b) => KINDS.includes(b.kind)).map((b, i) => ({
      id: String(b.id ?? `b${i + 1}`).slice(0, 16), kind: b.kind, name: String(b.name ?? "Block").slice(0, 60) || "Block",
      x: n(b.x, -50, 500), y: n(b.y, -50, 500), w: n(b.w, 0.3, 200), d: n(b.d, 0.3, 200), h: n(b.h, 0, 6), floors: Math.round(n(b.floors, 1, 6)),
      ...(b.shape && ["rect", "tree", "palm", "pergola"].includes(b.shape) ? { shape: b.shape } : {}),
    }));
    site.zoning = { blocks, road: ["top", "bottom", "left", "right"].includes(String(body.road)) ? body.road : "bottom", notes: String(body.notes ?? "").slice(0, 4000), savedAt: new Date().toISOString() };
    patch.site = site;
  }
  if (body.country) { site.country = countryOf(body.country).code; patch.site = site; }
  if (body.zone !== undefined) {
    // a class read from the title deed or permit is the government's record: it stays as read
    const { data: zl } = await supabase.from("project_layers").select("status, source").eq("project_id", id).eq("layer", "zone").maybeSingle();
    if (zl?.status === "confirmed" && zl.source !== "Studio") return Response.json({ error: "The zoning class comes from the title deed and can't be changed here." }, { status: 409 });
    const z = countryOf((site.country as string) ?? body.country).zones.find((q) => q.code === body.zone);
    patch.land_class = z ? zoneLabel(z) : "Zoning to confirm";
  }
  if (!Object.keys(patch).length) return Response.json({ ok: true });
  const { error, count } = await supabase.from("projects").update(patch, { count: "exact" }).eq("id", id);
  if (error || !count) return Response.json({ error: error?.message ?? "You can't change this project." }, { status: 403 });
  return Response.json({ ok: true });
}
