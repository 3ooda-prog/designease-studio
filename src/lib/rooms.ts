// Rooms of a project's plan, as the room list edits them. A room is a rectangle in metres (x0, x1 left to right,
// y0, y1 down the sheet) on one storey of the plan; "enclosed" rooms are walled all round with a door, the rest are
// zones of an open space.
import type { Box, Opening } from "@/lib/openings";

export const ROOM_TYPES = ["bedroom", "bath", "wc", "kitchen", "living", "majlis", "dining", "family", "lobby", "entry", "stair", "dress", "maid", "laundry", "store", "garage", "balcony", "terrace", "pool", "garden", "parking", "play", "office", "retail", "cafe", "void", "other"] as const;
export type PlanRoom = { r: [number, number, number, number]; id: string; name: string; type: string; group?: string; enclosed?: boolean };
export type PlanFloor = { name: string; level: string; rooms: PlanRoom[]; items?: Counter[] };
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

// Counters and worktops standing in the space: a body of joinery with a top. Positions are metres from the outline's
// top-left corner, as the room list shows them; length runs left to right, depth down the sheet.
export const COUNTER_BODIES = ["laminate", "veneer", "stainless", "painted", "stone"] as const;
export const BODY_LABEL: Record<string, string> = { laminate: "Laminate", veneer: "Wood veneer", stainless: "Stainless steel", painted: "Painted joinery", stone: "Same as the top" };
export type Counter = { id: string; name: string; x: number; y: number; w: number; d: number; h: number; top: string | null; body: string };

export function newCounter(floor: PlanFloor & { items?: Counter[] }, b: Box): Counter {
  let n = (floor.items?.length ?? 0) + 1, id = `counter${n}`;
  while (floor.items?.some((c) => c.id === id)) id = `counter${++n}`;
  const w = 1.6, d = 0.6;
  return { id, name: `Counter ${n}`, x: r2((b[1] - b[0] - w) / 2), y: r2((b[3] - b[2] - d) / 2), w, d, h: 0.9, top: null, body: "laminate" };
}

// what a counter takes to make: the worktop's area, the length of its exposed front and side edges, and the faces of
// its body (front and both ends; the back is against a wall or another counter)
export function counterQuantities(c: Counter) {
  const top = c.w * c.d, edge = c.w + 2 * c.d, body = (c.w + 2 * c.d) * Math.max(0, c.h - 0.03);
  return { top: r2(top), edge: r2(edge), body: r2(body) };
}

// Splits a room in two open zones, across (left and right) or along (front and back), at a distance from its start,
// so different parts of one space can take different floors.
export function splitRoom(floor: PlanFloor, id: string, across: boolean, at: number): PlanFloor {
  const i = floor.rooms.findIndex((r) => r.id === id);
  if (i < 0) return floor;
  const r = floor.rooms[i], [x0, x1, y0, y1] = r.r;
  const cut = across ? x0 + at : y0 + at;
  if (cut <= (across ? x0 : y0) + 0.3 || cut >= (across ? x1 : y1) - 0.3) return floor;
  const used = new Set(floor.rooms.map((q) => q.id));
  let bid = `${r.id}b`, n = 2;
  while (used.has(bid)) bid = `${r.id}b${n++}`;
  const [na, nb] = across ? ["left", "right"] : ["front", "back"];
  const a: PlanRoom = { ...r, name: `${r.name}, ${na}`, group: `${r.name}, ${na}`, enclosed: false, r: across ? [x0, r2(cut), y0, y1] : [x0, x1, y0, r2(cut)] };
  const b: PlanRoom = { ...r, id: bid, name: `${r.name}, ${nb}`, group: `${r.name}, ${nb}`, enclosed: false, r: across ? [r2(cut), x1, y0, y1] : [x0, x1, r2(cut), y1] };
  return { ...floor, rooms: [...floor.rooms.slice(0, i), a, b, ...floor.rooms.slice(i + 1)] };
}
