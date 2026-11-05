import { createClient } from "@/lib/supabase/server";
import { massing, ROOM_TYPES, WALL_SIDES, type Counter, type Plan, type RoomWalls } from "@/lib/rooms";
import type { Opening } from "@/lib/openings";

// the bodies a counter can have (as COUNTER_BODIES in rooms.ts)
const BODIES = ["laminate", "veneer", "stainless", "painted", "stone"];

// Saves the room list as the studio checked it: the plan, the storeys' massing that follows from it, the outline when
// the plot was only estimated from the rooms, and (after a size correction) the openings. The plan is marked as set
// by hand, so reading the drawings again doesn't replace it. Row-level security decides who may change the project.
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/rooms">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json()) as { plan: Plan; openings?: Opening[]; from?: "zoning" };
  const zoning = body.from === "zoning";
  const plan: Plan = {};
  for (const [k, f] of Object.entries(body.plan ?? {}).slice(0, 8)) {
    const rooms = (f?.rooms ?? []).slice(0, 80).flatMap((r) => {
      const v = (r.r ?? []).map(Number);
      if (v.length !== 4 || !v.every(Number.isFinite) || v[1] - v[0] < 0.2 || v[3] - v[2] < 0.2) return [];
      const name = String(r.name ?? "Room").slice(0, 60) || "Room";
      // walls set side by side: up or not, with up to 6 doors or openings each
      const walls = r.walls && typeof r.walls === "object" ? Object.fromEntries(WALL_SIDES.map((k) => {
        const w = (r.walls as Record<string, { on?: unknown; gaps?: unknown }>)[k] ?? {};
        const gaps = (Array.isArray(w.gaps) ? w.gaps : []).slice(0, 6).flatMap((g: { at?: unknown; w?: unknown; kind?: unknown }) => {
          const at = Number(g.at), gw = Number(g.w);
          return Number.isFinite(at) && Number.isFinite(gw) && gw >= 0.3 ? [{ at: r2(Math.max(0, at)), w: r2(Math.min(gw, 20)), kind: g.kind === "opening" ? "opening" as const : "door" as const }] : [];
        });
        return [k, { on: !!w.on, gaps }];
      })) as RoomWalls : undefined;
      const enclosed = walls ? WALL_SIDES.some((k) => walls[k].on) : !!r.enclosed;
      return [{ r: v.map(r2) as [number, number, number, number], id: String(r.id).slice(0, 24), name, group: name, type: (ROOM_TYPES as readonly string[]).includes(r.type) ? r.type : "other", enclosed, ...(walls ? { walls } : {}) }];
    });
    // counters and worktops in the space, sizes kept within what joinery can be
    const n = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || 0));
    const items: Counter[] = (Array.isArray(f?.items) ? f.items : []).slice(0, 40).map((c, i) => ({
      id: String(c.id ?? `counter${i + 1}`).slice(0, 24), name: String(c.name ?? "Counter").slice(0, 60) || "Counter",
      x: r2(n(c.x, 0, 200)), y: r2(n(c.y, 0, 200)), w: r2(n(c.w, 0.2, 12)), d: r2(n(c.d, 0.2, 3)), h: r2(n(c.h, 0.3, 2.4)),
      top: c.top ? String(c.top).slice(0, 60) : null, body: BODIES.includes(c.body) ? c.body : "laminate",
    }));
    if (rooms.length) plan[k.slice(0, 4)] = { name: String(f.name ?? k).slice(0, 40), level: String(f.level ?? "+0.00").slice(0, 10), rooms, ...(items.length ? { items } : {}) };
  }
  if (!Object.keys(plan).length) return Response.json({ error: "The plan needs at least one room." }, { status: 400 });

  const { data: p } = await supabase.from("projects").select("site").eq("id", id).maybeSingle();
  if (!p) return Response.json({ error: "Project not found." }, { status: 404 });
  const { data: plotLayer } = await supabase.from("project_layers").select("status").eq("project_id", id).eq("layer", "plot").maybeSingle();
  const site = { ...((p.site ?? {}) as Record<string, unknown>) };
  // storeys lowest first, as the 3D stacks them
  const lv = (s: string) => parseFloat(s.replace(/[^\d.+-]/g, "")) || 0;
  const order = Object.entries(plan).sort((a, b) => lv(a[1].level) - lv(b[1].level));
  const m = massing(order.map(([, f]) => f));
  site.floors = m.floors;
  site.landscape = { ...((site.landscape ?? {}) as object), pool: undefined, paving: undefined, ...m.landscape };
  if (!plotLayer || plotLayer.status === "estimated") {
    const all = order.flatMap(([, f]) => f.rooms.map((r) => r.r));
    const [x0, x1, y0, y1] = [Math.min(...all.map((r) => r[0])) - 1, Math.max(...all.map((r) => r[1])) + 1, Math.min(...all.map((r) => r[2])) - 1, Math.max(...all.map((r) => r[3])) + 1].map(r2);
    site.plot = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }
  if (Array.isArray(body.openings)) site.interior = {
    openings: body.openings.slice(0, 200).filter((o) => ["door", "window", "shopfront", "opening"].includes(o.kind) && ["top", "bottom", "left", "right"].includes(o.wall) && Number.isFinite(o.at) && Number.isFinite(o.width))
      .map((o) => ({ id: String(o.id).slice(0, 20), kind: o.kind, wall: o.wall, floor: String(o.floor).slice(0, 8), at: r2(o.at), width: r2(o.width) })),
    source: "hand",
  };
  site.planFrom = zoning ? "zoning" : "hand";
  const { error, count } = await supabase.from("projects").update({ plan, site, model_mode: "Full model" }, { count: "exact" }).eq("id", id);
  if (error || !count) return Response.json({ error: error?.message ?? "You can't change this project." }, { status: 403 });
  await supabase.from("project_layers").upsert(zoning
    ? { project_id: id, layer: "rooms", status: "estimated", source: "Zoning v1", note: "Indicative blocks from the discovery meeting, to be replaced by the designer's 2Ds.", updated_at: new Date().toISOString() }
    : { project_id: id, layer: "rooms", status: "confirmed", source: "Room list", note: "Rooms checked and edited by the studio.", updated_at: new Date().toISOString() }, { onConflict: "project_id,layer" });
  return Response.json({ ok: true });
}
