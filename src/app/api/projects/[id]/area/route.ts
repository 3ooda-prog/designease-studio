import { createClient } from "@/lib/supabase/server";
import { analyseArea, readArea, type AreaContext } from "@/lib/areaContext";
import type { LatLng } from "@/lib/geo";

export const maxDuration = 60;

// Reads the block around a project from map data and writes the site analysis notes. Body (all optional):
// { location } to set or move the point, { unit } to place the unit by hand (re-analyses without refetching),
// { refresh: true } to read the map servers again, { reload: true } to redraw from the shared map (after a building is
// added). Row-level security decides who may change the project.
export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/area">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { location?: LatLng & { url?: string }; unit?: { x: number; y: number } | null; refresh?: boolean; reload?: boolean };
  const { data: p } = await supabase.from("projects").select("id, scope, location, maps_url, context").eq("id", id).maybeSingle();
  if (!p) return Response.json({ error: "Project not found." }, { status: 404 });

  const location = body.location ? { lat: Number(body.location.lat), lng: Number(body.location.lng) } : (p.location as LatLng | null);
  if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) return Response.json({ error: "Add the project's maps link first." }, { status: 422 });
  const prev = p.context as AreaContext | null;
  const moved = !prev || prev.origin.lat !== location.lat || prev.origin.lng !== location.lng;
  try {
    const base = moved || body.refresh || body.reload || !prev ? await readArea(supabase, location, p.scope === "interior" ? 140 : 180, !!body.refresh) : prev;
    const unit = body.unit !== undefined ? body.unit : moved ? null : prev?.unit ?? null;
    const context: AreaContext = { ...base, unit, notes: [] };
    context.notes = analyseArea(context, p.scope);
    const patch: Record<string, unknown> = { context, location };
    if (body.location?.url) patch.maps_url = body.location.url;
    const { error, count } = await supabase.from("projects").update(patch, { count: "exact" }).eq("id", id);
    if (error) throw error;
    if (!count) return Response.json({ error: "You can't change this project." }, { status: 403 });
    return Response.json({ ok: true, context });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
