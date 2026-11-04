// Rooms of a project's plan, as the room list edits them. A room is a rectangle in metres (x0, x1 left to right,
// y0, y1 down the sheet) on one storey of the plan; "enclosed" rooms are walled all round with a door, the rest are
// zones of an open space.
import type { Box, Opening } from "@/lib/openings";

export const ROOM_TYPES = ["bedroom", "bath", "wc", "kitchen", "living", "majlis", "dining", "family", "lobby", "entry", "stair", "dress", "maid", "laundry", "store", "garage", "balcony", "terrace", "pool", "garden", "parking", "play", "office", "retail", "cafe", "void", "other"] as const;
export type PlanRoom = { r: [number, number, number, number]; id: string; name: string; type: string; group?: string; enclosed?: boolean };
export type PlanFloor = { name: string; level: string; rooms: PlanRoom[] };
export type Plan = Record<string, PlanFloor>;

const r2 = (n: number) => Math.round(n * 100) / 100;

// A drawing read at the wrong scale is fixed by giving the unit's true width and length: every room and every
// opening stretches from the outline's top-left corner.
export function scalePlan(plan: Plan, ops: Opening[], b: Box, width: number, length: number) {
  const sx = width / (b[1] - b[0]), sy = length / (b[3] - b[2]);
  const X = (x: number) => r2(b[0] + (x - b[0]) * sx), Y = (y: number) => r2(b[2] + (y - b[2]) * sy);
  const next: Plan = Object.fromEntries(Object.entries(plan).map(([k, f]) => [k, { ...f, rooms: f.rooms.map((r) => ({ ...r, r: [X(r.r[0]), X(r.r[1]), Y(r.r[2]), Y(r.r[3])] as PlanRoom["r"] })) }]));
  const nextOps = ops.map((o) => { const s = o.wall === "top" || o.wall === "bottom" ? sx : sy; return { ...o, at: r2(o.at * s), width: r2(o.width * s) }; });
  return { plan: next, ops: nextOps };
}

// A new room: a 2 by 1.8 m enclosed room in the middle of the outline, with an id unique on its storey.
export function newRoom(floor: PlanFloor, b: Box, name = "New room", type = "wc"): PlanRoom {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "room";
  let id = base, n = 2;
  while (floor.rooms.some((r) => r.id === id)) id = `${base}${n++}`;
  const cx = (b[0] + b[1]) / 2, cy = (b[2] + b[3]) / 2;
  return { id, name, type, group: name, enclosed: true, r: [r2(cx - 1), r2(cx + 1), r2(cy - 0.9), r2(cy + 0.9)] };
}

// Spaces open to the sky: they stay in the finishes plan (deck tiles, pool tiles) but aren't walled or roofed in 3D.
// A garage drawn without walls is a car port or open parking.
export const OUTDOOR_TYPES = ["balcony", "terrace", "pool", "garden", "parking"];
export const isOutdoor = (r: { type: string; enclosed?: boolean }) => OUTDOOR_TYPES.includes(r.type) || (r.type === "garage" && r.enclosed === false);

// The building's massing and landscape that follow from a plan (storeys lowest first): rooms under a roof become
// volumes, a ground-floor pool becomes water, and decks, parking and paths become paving. Voids are left out.
export function massing(storeys: { rooms: { r: number[]; type: string; enclosed?: boolean }[] }[]) {
  const floors = storeys.map((f) => f.rooms.filter((r) => r.type !== "void" && !isOutdoor(r)).map((r) => ({ r: [...r.r] })));
  const ground = storeys[0]?.rooms ?? [];
  const area = (r: number[]) => (r[1] - r[0]) * (r[3] - r[2]);
  const pools = ground.filter((r) => r.type === "pool").map((r) => r.r).sort((a, b) => area(b) - area(a));
  const paving = ground.filter((r) => isOutdoor(r) && r.type !== "pool" && r.type !== "garden").map((r) => [...r.r]);
  // the engine draws one pool as [x, y, width, depth]; any further pool is paved like a deck
  pools.slice(1).forEach((r) => paving.push([...r]));
  const landscape: { pool?: number[]; paving?: number[][] } = {};
  if (pools[0]) landscape.pool = [pools[0][0], pools[0][2], r2(pools[0][1] - pools[0][0]), r2(pools[0][3] - pools[0][2])];
  if (paving.length) landscape.paving = paving;
  return { floors, landscape };
}
