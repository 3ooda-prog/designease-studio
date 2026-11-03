import { createClient } from "@/lib/supabase/server";
import type { Opening } from "@/lib/openings";

const KINDS = ["door", "window", "shopfront", "opening"], SIDES = ["top", "bottom", "left", "right"];

// Saves the doors, windows and shopfront a person set on an interior project (site.interior), marked as set by hand
// so a later reading of the drawings doesn't replace them. Row-level security decides who may change the project.
export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/openings">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { openings } = (await req.json()) as { openings: Opening[] };
  if (!Array.isArray(openings) || openings.length > 200) return Response.json({ error: "Send a list of openings." }, { status: 400 });
  const clean = openings
    .filter((o) => KINDS.includes(o.kind) && SIDES.includes(o.wall) && typeof o.floor === "string" && Number.isFinite(o.at) && Number.isFinite(o.width))
    .map((o) => ({ id: String(o.id).slice(0, 20), kind: o.kind, wall: o.wall, floor: o.floor.slice(0, 8), at: Math.round(o.at * 100) / 100, width: Math.round(o.width * 100) / 100 }));
  const { data: p } = await supabase.from("projects").select("site").eq("id", id).maybeSingle();
  if (!p) return Response.json({ error: "Project not found." }, { status: 404 });
  const site = { ...((p.site ?? {}) as object), interior: { openings: clean, source: "hand" } };
  const { error, count } = await supabase.from("projects").update({ site }, { count: "exact" }).eq("id", id);
  if (error || !count) return Response.json({ error: error?.message ?? "You can't change this project." }, { status: 403 });
  return Response.json({ ok: true });
}
