import { createClient } from "@/lib/supabase/server";
import { boxOf } from "@/lib/areaContext";
import { fromLocal, type LatLng } from "@/lib/geo";

// Adds a building the public map lacks to the studio's shared map, from an outline in metres around a project's
// point; or removes one the studio added (DELETE ?id=). Row-level security keeps clients out and lets people remove
// only what they added (admins anything).
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = (await req.json()) as { projectId?: string; origin: LatLng; outline: [number, number][]; name?: string; kind?: string; storeys?: number; source: "traced" | "drawn"; note?: string };
  if (!b.origin || !Array.isArray(b.outline) || b.outline.length < 3) return Response.json({ error: "An outline needs at least three corners." }, { status: 400 });
  const pts = b.outline.map(([x, y]) => fromLocal(b.origin, x, y));
  const storeys = Number(b.storeys) > 0 ? Math.min(60, Number(b.storeys)) : 2;
  const { data, error } = await supabase.from("map_buildings").insert({
    source: b.source === "drawn" ? "drawn" : "traced", name: b.name?.trim() || null, kind: b.kind || "building",
    levels: storeys, height: storeys * 3.4, estimated: true, outline: pts.map((p) => [p.lat, p.lng]), ...boxOf(pts),
    added_by: user.id, project_id: b.projectId ?? null, note: b.note ?? null,
  }).select("id").single();
  if (error) return Response.json({ error: error.message.includes("row-level") ? "Only studio staff can add to the map." : error.message }, { status: 403 });
  return Response.json({ ok: true, id: data.id });
}

export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  const { error, count } = await supabase.from("map_buildings").delete({ count: "exact" }).eq("id", id ?? "");
  if (error || !count) return Response.json({ error: error?.message ?? "You can only remove buildings you added." }, { status: 403 });
  return Response.json({ ok: true });
}
