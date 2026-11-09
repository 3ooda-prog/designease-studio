import { createClient } from "@/lib/supabase/server";
import { applyRead } from "@/lib/readDocument";

// Rebuilds the project's model from every document already read, without reading them again: the surveyed plot
// first, then the drawing set with the most rooms (its storeys lined up by their stairs and the plot placed around
// them), then levels and details from the rest. Rooms checked by hand on the room list are kept; only traced ones are
// redrawn. Row-level security decides who may change the project.
type Extracted = Parameters<typeof applyRead>[3] & { floors?: { rooms?: unknown[] }[] };

export async function POST(_req: Request, ctx: RouteContext<"/api/projects/[id]/rebuild">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const { data: p } = await supabase.from("projects").select("site").eq("id", id).maybeSingle();
  if (!p) return Response.json({ error: "Project not found." }, { status: 404 });
  const { data: docs } = await supabase.from("documents").select("id, title, need_key, created_at, extracted").eq("project_id", id).not("extracted", "is", null).order("created_at");
  const list = (docs ?? []).filter((d) => d.extracted && typeof d.extracted === "object") as { id: string; title: string | null; need_key: string | null; extracted: Extracted }[];
  if (!list.length) return Response.json({ error: "No documents have been read for this project yet." }, { status: 400 });

  const site = { ...((p.site ?? {}) as Record<string, unknown>) };
  const byHand = site.planFrom === "hand";
  // start the traced parts again; zoning, hand-set openings, landscaping and the location stay
  delete site.survey; delete site.planPlot; delete site.elevations;
  if (site.facadeFrom !== "hand") delete site.facadePlan;
  if (!byHand) delete site.planFrom;
  const { error, count } = await supabase.from("projects").update({ site }, { count: "exact" }).eq("id", id);
  if (error || !count) return Response.json({ error: error?.message ?? "You can't change this project." }, { status: 403 });

  const rooms = (d: { extracted: Extracted }) => (d.extracted.floors ?? []).reduce((n, f) => n + (f.rooms?.length ?? 0), 0);
  const drawingKinds = new Set(["arch", "cad", "struct"]);
  const surveys = list.filter((d) => (d.extracted.plot?.points?.length ?? 0) >= 3);
  const withRooms = list.filter((d) => rooms(d) > 0);
  const planDoc = byHand ? null : [...withRooms].sort((a, b) => Number(drawingKinds.has(b.need_key ?? "")) - Number(drawingKinds.has(a.need_key ?? "")) || rooms(b) - rooms(a))[0] ?? null;
  const rest = list.filter((d) => !surveys.includes(d) && d !== planDoc);

  const used: string[] = [];
  const apply = async (d: (typeof list)[number], rebuild = false) => {
    const x = d.extracted;
    await applyRead(supabase, id, d.id, x, (x.floors ?? []) as Parameters<typeof applyRead>[4], x.doc_type === "other" ? d.need_key : x.doc_type, x.title || d.title || "Document", { rebuild });
    used.push(x.title || d.title || "Document");
  };
  for (const d of surveys) await apply(d);
  if (planDoc) await apply(planDoc, true);
  for (const d of rest) await apply(d);
  // with hand-checked rooms and no drawing set to apply, the plot is still placed around those rooms
  if (byHand && !surveys.length && !rest.length) return Response.json({ ok: true, used });
  return Response.json({ ok: true, used, planFrom: planDoc?.extracted.title || planDoc?.title || null, kept: byHand ? "Rooms checked by hand were kept." : null });
}
