// Doors, windows and shopfronts in the outer walls of an interior project. Each sits on one side of the unit's outline
// (the box around all its rooms), on one storey, measured along that wall: top and bottom walls run left to right
// from the outline's left edge, left and right walls run down the sheet from its top edge. Kept on the project as
// site.interior = { openings, source }; "hand" means a person set them, so a later reading never overwrites them.

export type Side = "top" | "bottom" | "left" | "right";
export type OpeningKind = "door" | "window" | "shopfront" | "opening";
export type Opening = { id: string; kind: OpeningKind; wall: Side; floor: string; at: number; width: number };
export type InteriorSetup = { openings: Opening[]; source: "estimated" | "traced" | "hand" };
export type Box = [number, number, number, number];   // x0, x1, y0, y1 in metres, drawing frame (y down the sheet)

export const OPENING_LABEL: Record<OpeningKind, string> = { door: "Door", window: "Window", shopfront: "Shopfront glazing", opening: "Open archway" };
export const DEFAULT_WIDTH: Record<OpeningKind, number> = { door: 1.0, window: 1.5, shopfront: 4, opening: 1.4 };

export const wallLength = (b: Box, s: Side) => (s === "top" || s === "bottom" ? b[1] - b[0] : b[3] - b[2]);
export const newId = () => Math.random().toString(36).slice(2, 9);

// Keeps an opening on its wall: at least 0.3 m wide and inside the wall's length.
export function clampOpening(o: Opening, b: Box): Opening {
  const len = wallLength(b, o.wall), width = Math.max(0.3, Math.min(o.width, len));
  return { ...o, width, at: Math.max(0, Math.min(o.at, len - width)) };
}

// Where a drawn segment (from a floor plan) sits on the outline: the nearest side within a metre, or none for an
// opening between rooms inside the unit.
export function onWall(b: Box, x0: number, y0: number, x1: number, y1: number): { wall: Side; at: number; width: number } | null {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const d: [Side, number][] = [["top", Math.abs(my - b[2])], ["bottom", Math.abs(my - b[3])], ["left", Math.abs(mx - b[0])], ["right", Math.abs(mx - b[1])]];
  const [wall, dist] = d.sort((p, q) => p[1] - q[1])[0];
  if (dist > 1) return null;
  const along = wall === "top" || wall === "bottom" ? [x0 - b[0], x1 - b[0]] : [y0 - b[2], y1 - b[2]];
  const at = Math.min(...along), width = Math.abs(along[1] - along[0]);
  return width < 0.3 ? null : { wall, at, width };
}

// Before anyone sets them: glazing along the side nearest the reception or entrance, with a door at that zone. Fixed
// ids, since this runs while the page renders.
export function estimatedOpenings(rooms: { r: number[]; name: string }[], b: Box, floor: string): Opening[] {
  if (!rooms.length) return [];
  const ent = rooms.find((r) => /recep|entr|lobby|foyer|counter|shop ?front/i.test(r.name)) ?? rooms[0];
  const ex = (ent.r[0] + ent.r[1]) / 2, ey = (ent.r[2] + ent.r[3]) / 2;
  const dist: [Side, number][] = [["top", ey - b[2]], ["bottom", b[3] - ey], ["left", ex - b[0]], ["right", b[1] - ex]];
  const wall = dist.sort((p, q) => p[1] - q[1])[0][0];
  const len = wallLength(b, wall), centre = wall === "top" || wall === "bottom" ? ex - b[0] : ey - b[2];
  return [
    { id: "est-glazing", kind: "shopfront", wall, floor, at: 0, width: len },
    clampOpening({ id: "est-door", kind: "door", wall, floor, at: centre - 0.6, width: 1.2 }, b),
  ];
}
