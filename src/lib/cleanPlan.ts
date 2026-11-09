// Turns rooms traced from floor plans into a building the 3D can draw cleanly. Traced rooms rarely meet exactly: a
// wall drawn at 13.56 m on one side and 13.74 m on the other, a first floor 4 cm off the ground floor. Drawn as they
// are, every one of those slips becomes a sliver of wall, slab or parapet. So the edges of every storey are snapped
// to one shared set of wall lines, each storey's rooms are merged into a few blocks whose edges meet exactly, and the
// windows, doors, garage door and balconies read from the drawings are put on the blocks' outer walls.

import { isOutdoor } from "@/lib/rooms";

type Rect = [number, number, number, number]; // x0, x1, y0, y1
type Side = "top" | "bottom" | "left" | "right";
export type RoomLike = { name: string; type: string; enclosed?: boolean; x0: number; x1: number; y0: number; y1: number };
export type OpeningLike = { kind: string; x0: number; y0: number; x1: number; y1: number };
export type StoreyLike = { name: string; rooms: RoomLike[]; openings?: OpeningLike[] };
export type Block = { r: Rect } & Partial<Record<Side, "garage">>;
/** An opening on an outer wall, in the 3D's terms: the wall line c on that side of a block, the run along it and the
 *  sill and head above the storey's floor. */
export type FacadeOpening = { c: number; f: number; side: Side; at: [number, number]; y: [number, number]; t?: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const SNAP = 0.45;

// one value per wall line: values closer than SNAP to the first of their group become the group's strongest value
// (the one with the most wall length behind it), so a wall read twice lands on one line
function lines(values: { v: number; w: number }[]) {
  const sorted = [...values].sort((a, b) => a.v - b.v);
  // values chained by near-misses (each within 0.25 m of the next) form a group; a group wider than a wall is split at
  // its widest gap until every group is at most 0.6 m across
  const chains: { v: number; w: number }[][] = [];
  for (const x of sorted) {
    const g = chains[chains.length - 1];
    if (g && x.v - g[g.length - 1].v <= 0.25) g.push(x); else chains.push([x]);
  }
  const split = (g: { v: number; w: number }[]): { v: number; w: number }[][] => {
    if (g[g.length - 1].v - g[0].v <= 0.6) return [g];
    let at = 1;
    for (let i = 1; i < g.length; i++) if (g[i].v - g[i - 1].v > g[at].v - g[at - 1].v) at = i;
    return [...split(g.slice(0, at)), ...split(g.slice(at))];
  };
  const map = new Map<number, number>(), reps: number[] = [];
  for (const g of chains.flatMap(split)) {
    const byV = new Map<number, number>();
    g.forEach((x) => byV.set(x.v, (byV.get(x.v) ?? 0) + x.w));
    const rep = [...byV.entries()].sort((a, b) => b[1] - a[1])[0][0];
    reps.push(rep);
    g.forEach((x) => map.set(x.v, rep));
  }
  return (v: number) => {
    const m = map.get(v);
    if (m !== undefined) return m;
    let best = v, d = Infinity;
    for (const r of reps) { const e = Math.abs(r - v); if (e < d) { d = e; best = r; } }
    return d <= SNAP ? best : v;
  };
}

/** Snaps every storey's rooms and openings to shared wall lines, so rooms meet without gaps and storeys line up. */
export function snapStoreys<S extends StoreyLike>(storeys: S[]): S[] {
  const xs: { v: number; w: number }[] = [], ys: { v: number; w: number }[] = [];
  for (const s of storeys) for (const r of s.rooms) {
    const w = Math.abs(r.y1 - r.y0), h = Math.abs(r.x1 - r.x0);
    xs.push({ v: r.x0, w }, { v: r.x1, w }); ys.push({ v: r.y0, w: h }, { v: r.y1, w: h });
  }
  if (!xs.length) return storeys;
  const sx = lines(xs), sy = lines(ys);
  return storeys.map((s) => ({
    ...s,
    rooms: s.rooms
      .map((r) => ({ ...r, x0: sx(Math.min(r.x0, r.x1)), x1: sx(Math.max(r.x0, r.x1)), y0: sy(Math.min(r.y0, r.y1)), y1: sy(Math.max(r.y0, r.y1)) }))
      .filter((r) => r.x1 - r.x0 > 0.3 && r.y1 - r.y0 > 0.3),
    ...(s.openings ? {
      openings: s.openings.map((o) => {
        const vertical = Math.abs(o.x1 - o.x0) < Math.abs(o.y1 - o.y0);
        // the wall line snaps; the run along the wall stays as read
        return vertical ? { ...o, x0: sx((o.x0 + o.x1) / 2), x1: sx((o.x0 + o.x1) / 2) } : { ...o, y0: sy((o.y0 + o.y1) / 2), y1: sy((o.y0 + o.y1) / 2) };
      }),
    } : {}),
  }));
}

const roofed = (r: RoomLike) => r.type !== "void" && !isOutdoor(r);

/** Merges one storey's (snapped) rooms into a few blocks whose shared edges meet exactly. The garage stays a block
 *  of its own so its door can be drawn across it. Small gaps left between rooms inside the building are filled. */
export function storeyBlocks(rooms: RoomLike[]): { blocks: Block[]; garage: Rect | null } {
  const inside = rooms.filter(roofed);
  if (!inside.length) return { blocks: [], garage: null };
  const X = [...new Set(inside.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  const Y = [...new Set(inside.flatMap((r) => [r.y0, r.y1]))].sort((a, b) => a - b);
  const nx = X.length - 1, ny = Y.length - 1;
  // 0 empty, 1 room, 2 garage
  const cell: number[][] = Array.from({ length: ny }, () => Array(nx).fill(0));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
    const hit = inside.filter((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
    if (hit.length) cell[j][i] = hit.some((r) => r.type === "garage") ? 2 : 1;
  }
  // fill holes: empty cells not reachable from the outside, when the hole is small (a gap between rooms, not a court)
  const seen: boolean[][] = Array.from({ length: ny }, () => Array(nx).fill(false));
  const flood = (si: number, sj: number) => {
    const out: [number, number][] = [], st: [number, number][] = [[si, sj]];
    seen[sj][si] = true;
    let edge = false;
    while (st.length) {
      const [i, j] = st.pop()!;
      out.push([i, j]);
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) edge = true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a >= 0 && b >= 0 && a < nx && b < ny && !seen[b][a] && !cell[b][a]) { seen[b][a] = true; st.push([a, b]); }
      }
    }
    return { out, edge };
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!cell[j][i] && !seen[j][i]) {
    const { out, edge } = flood(i, j);
    const area = out.reduce((s, [a, b]) => s + (X[a + 1] - X[a]) * (Y[b + 1] - Y[b]), 0);
    if (!edge && area < 12) out.forEach(([a, b]) => (cell[b][a] = 1));
  }
  // close slots: an empty run narrower than 0.8 m with rooms on both sides (along a row or down a column) is a wall
  // or a misread gap, not a space between two parts of the house
  for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) if (!cell[j][i] && cell[j][i - 1]) {
    let k = i; while (k < nx && !cell[j][k]) k++;
    if (k < nx && X[k] - X[i] < 0.8) for (let m = i; m < k; m++) cell[j][m] = 1;
  }
  for (let i = 0; i < nx; i++) for (let j = 1; j < ny; j++) if (!cell[j][i] && cell[j - 1][i]) {
    let k = j; while (k < ny && !cell[k][i]) k++;
    if (k < ny && Y[k] - Y[j] < 0.8) for (let m = j; m < k; m++) cell[m][i] = 1;
  }
  // runs of equal cells along each row, then rows with the same runs stacked into one block
  const blocks: Block[] = [];
  let open: { i0: number; i1: number; v: number; j0: number }[] = [];
  const close = (o: { i0: number; i1: number; v: number; j0: number }, j1: number) => blocks.push({ r: [X[o.i0], X[o.i1], Y[o.j0], Y[j1]] as Rect, ...(o.v === 2 ? { garageBlock: true } : {}) } as Block);
  for (let j = 0; j <= ny; j++) {
    const runs: { i0: number; i1: number; v: number }[] = [];
    if (j < ny) for (let i = 0; i < nx;) {
      const v = cell[j][i];
      if (!v) { i++; continue; }
      let k = i; while (k < nx && cell[j][k] === v) k++;
      runs.push({ i0: i, i1: k, v }); i = k;
    }
    const next: typeof open = [];
    for (const o of open) {
      const same = runs.find((r) => r.i0 === o.i0 && r.i1 === o.i1 && r.v === o.v);
      if (same) { next.push(o); runs.splice(runs.indexOf(same), 1); } else close(o, j);
    }
    for (const r of runs) next.push({ ...r, j0: j });
    open = next;
  }
  const g = blocks.filter((b) => (b as { garageBlock?: boolean }).garageBlock);
  const garage = g.length ? ([Math.min(...g.map((b) => b.r[0])), Math.max(...g.map((b) => b.r[1])), Math.min(...g.map((b) => b.r[2])), Math.max(...g.map((b) => b.r[3]))] as Rect) : null;
  return { blocks: blocks.map((b) => { const { garageBlock, ...rest } = b as Block & { garageBlock?: boolean }; void garageBlock; return { ...rest, r: rest.r.map(r2) as Rect }; }), garage };
}

// the parts of a block's side that face outside (not against another block of the same storey)
function outside(b: Block, all: Block[], side: Side): [number, number][] {
  const [x0, x1, y0, y1] = b.r;
  let iv: [number, number][] = side === "top" || side === "bottom" ? [[x0, x1]] : [[y0, y1]];
  const cut = (a: number, c: number) => { iv = iv.flatMap(([s, e]) => (c <= s || a >= e ? [[s, e]] : [[s, Math.max(s, a)], [Math.min(e, c), e]].filter(([p, q]) => q - p > 0.05)) as [number, number][]); };
  for (const o of all) {
    if (o === b) continue;
    const r = o.r;
    if (side === "top" && Math.abs(r[3] - y0) < 0.01) cut(r[0], r[1]);
    if (side === "bottom" && Math.abs(r[2] - y1) < 0.01) cut(r[0], r[1]);
    if (side === "left" && Math.abs(r[1] - x0) < 0.01) cut(r[2], r[3]);
    if (side === "right" && Math.abs(r[0] - x1) < 0.01) cut(r[2], r[3]);
  }
  return iv;
}
const lineOf = (b: Block, side: Side) => ({ top: b.r[2], bottom: b.r[3], left: b.r[0], right: b.r[1] })[side];
const horizontal = (side: Side) => side === "top" || side === "bottom";

/** The whole building for the 3D, from snapped storeys (lowest first) and each storey's height. */
export function buildingFrom(storeys: StoreyLike[], heights: number[]) {
  const per = storeys.map((s) => storeyBlocks(s.rooms));
  const floors: Block[][] = per.map((p) => p.blocks);
  const openings: FacadeOpening[] = [];
  const balconies: { r: Rect; floor: number }[] = [];

  // where an opening read on a storey's outer wall sits on that storey's blocks
  const place = (f: number, o: OpeningLike) => {
    const vertical = Math.abs(o.x1 - o.x0) < Math.abs(o.y1 - o.y0);
    const c = vertical ? (o.x0 + o.x1) / 2 : (o.y0 + o.y1) / 2;
    const a = vertical ? Math.min(o.y0, o.y1) : Math.min(o.x0, o.x1), z = vertical ? Math.max(o.y0, o.y1) : Math.max(o.x0, o.x1);
    let best: { b: Block; side: Side; d: number; run: [number, number] } | null = null;
    for (const b of floors[f]) for (const side of (vertical ? ["left", "right"] : ["top", "bottom"]) as Side[]) {
      const d = Math.abs(lineOf(b, side) - c);
      if (d > 0.6) continue;
      for (const run of outside(b, floors[f], side)) {
        if (Math.min(z, run[1]) - Math.max(a, run[0]) < 0.2) continue;
        if (!best || d < best.d) best = { b, side, d, run };
      }
    }
    return best ? { ...best, at: [r2(Math.max(a, best.run[0] + 0.05)), r2(Math.min(z, best.run[1] - 0.05))] as [number, number] } : null;
  };

  per.forEach((p, f) => {
    const h = heights[f] ?? 3.2;
    const reads = storeys[f].openings ?? [];
    // the garage door: across the garage on the side where a wide opening or door was read, else its longest outer side
    if (p.garage) {
      const gb = floors[f].filter((b) => b.r[0] >= p.garage![0] - 0.01 && b.r[1] <= p.garage![1] + 0.01 && b.r[2] >= p.garage![2] - 0.01 && b.r[3] <= p.garage![3] + 0.01);
      let pick: { b: Block; side: Side } | null = null;
      for (const o of reads) {
        const at = place(f, o);
        if (at && gb.includes(at.b) && (o.kind === "opening" || at.at[1] - at.at[0] > 2.2)) { pick = { b: at.b, side: at.side }; break; }
      }
      if (!pick) {
        let len = 0;
        for (const b of gb) for (const side of ["bottom", "left", "right", "top"] as Side[]) {
          const l = outside(b, floors[f], side).reduce((s, [x, y]) => s + y - x, 0);
          if (l > len + 0.3) { len = l; pick = { b, side }; }
        }
      }
      if (pick) pick.b[pick.side] = "garage";
    }
    for (const o of reads) {
      const at = place(f, o);
      if (!at || at.at[1] - at.at[0] < 0.3 || at.b[at.side] === "garage") continue;
      const t = o.kind === "door" ? "door" : o.kind === "window" ? undefined : "glassdoor";
      const y: [number, number] = o.kind === "window" ? [0.9, r2(Math.max(2.1, Math.min(h - 0.5, 2.7)))] : o.kind === "door" ? [0, 2.4] : [0, r2(Math.max(2.4, h - 0.4))];
      openings.push({ c: lineOf(at.b, at.side), f, side: at.side, at: at.at, y, ...(t ? { t } : {}) });
    }
    // balconies: a balcony or terrace on an upper storey that sticks out past the storey below (one on the roof below is a roof terrace, edged by the parapet)
    if (f > 0) for (const r of storeys[f].rooms) {
      if (r.type !== "balcony" && r.type !== "terrace") continue;
      const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      const onRoof = floors[f - 1].some((b) => cx > b.r[0] && cx < b.r[1] && cy > b.r[2] && cy < b.r[3]);
      if (!onRoof) balconies.push({ r: [r.x0, r.x1, r.y0, r.y1].map(r2) as Rect, floor: f });
    }
  });
  return { floors, openings, balconies };
}

// ---- elevations: the windows and doors of each side with their real heights ----

/** One elevation as read from a drawing: which side of the plans it shows (when the sheet says), its width, whether
 *  the garage door or main entrance is on it, and every opening per storey, measured from its left end as drawn. */
export type ElevationRead = {
  name: string; plan_side: Side | "unknown"; width_m: number; garage_door: boolean; main_entrance: boolean;
  openings: { storey: number; kind: string; x0: number; x1: number; sill: number; head: number }[];
};

const SIDES: Side[] = ["top", "bottom", "left", "right"];
const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };
// standing outside the front and facing it, the side on your right hand
const RIGHT_OF: Record<Side, Side> = { bottom: "right", left: "bottom", top: "left", right: "top" };
const garageSideOf = (floors: Block[][]) => (floors[0] ?? []).flatMap((b) => SIDES.filter((s) => b[s] === "garage"))[0] ?? null;

/** Which side of the plans each elevation shows: as the sheet says, else the garage door's side, else by its name
 *  (front, rear, left, right) from the front, else by its width against the building's width and depth. */
export function elevationSides(floors: Block[][], elevations: ElevationRead[]): (Side | null)[] {
  const all = floors.flat();
  if (!all.length) return elevations.map(() => null);
  const W = Math.max(...all.map((b) => b.r[1])) - Math.min(...all.map((b) => b.r[0]));
  const D = Math.max(...all.map((b) => b.r[3])) - Math.min(...all.map((b) => b.r[2]));
  const garageSide = garageSideOf(floors);
  const known = (e?: ElevationRead) => (e && e.plan_side !== "unknown" ? e.plan_side : null);
  const front: Side = garageSide ?? known(elevations.find((e) => /front/i.test(e.name))) ?? known(elevations.find((e) => e.main_entrance)) ?? "bottom";
  const used = new Set<Side>();
  const out = elevations.map((e) => {
    let s: Side | null = known(e);
    if (!s && e.garage_door && garageSide) s = garageSide;
    if (!s && /front|entrance|main/i.test(e.name)) s = front;
    else if (!s && /rear|back/i.test(e.name)) s = OPPOSITE[front];
    else if (!s && /right/i.test(e.name)) s = RIGHT_OF[front];
    else if (!s && /left/i.test(e.name)) s = OPPOSITE[RIGHT_OF[front]];
    if (s) used.add(s);
    return s;
  });
  // the rest by width: the closer of the building's width (top and bottom) or depth (left and right), first free side
  return out.map((s, i) => {
    if (s) return s;
    const w = elevations[i].width_m;
    const pair: Side[] = w > 0 && Math.abs(w - D) < Math.abs(w - W) ? ["left", "right"] : ["bottom", "top"];
    const free = pair.find((p) => !used.has(p)) ?? null;
    if (free) used.add(free);
    return free;
  });
}

/** The facade from the elevations, side by side: where an elevation shows a side, its openings (with their sills and
 *  heads) replace the ones read off the plans on that side; other sides keep the plans' openings. */
export function composeFacade(floors: Block[][], planOpenings: FacadeOpening[], elevations: ElevationRead[], heights: number[]) {
  const all = floors.flat();
  if (!all.length || !elevations.length) return { openings: planOpenings, fromElevations: [] as Side[] };
  const sides = elevationSides(floors, elevations);
  const X0 = Math.min(...all.map((b) => b.r[0])), X1 = Math.max(...all.map((b) => b.r[1]));
  const Y0 = Math.min(...all.map((b) => b.r[2])), Y1 = Math.max(...all.map((b) => b.r[3]));
  const out: FacadeOpening[] = [];
  const covered = new Set<Side>();
  elevations.forEach((e, k) => {
    const side = sides[k];
    if (!side || !e.openings?.length) return;
    covered.add(side);
    const extent = horizontal(side) ? X1 - X0 : Y1 - Y0;
    const scale = e.width_m > 0 && e.width_m / extent > 0.75 && e.width_m / extent < 1.33 ? extent / e.width_m : 1;
    // from the elevation's left end (as seen from outside) to plan coordinates along that side
    const along = (x: number) => ({ bottom: X0 + x * scale, top: X1 - x * scale, left: Y0 + x * scale, right: Y1 - x * scale })[side];
    const outer = side === "bottom" || side === "right" ? (a: number, b: number) => a > b : (a: number, b: number) => a < b;
    for (const o of e.openings) {
      const f = Math.max(0, Math.min(floors.length - 1, Math.round(o.storey)));
      const p = [along(o.x0), along(o.x1)].sort((a, b) => a - b);
      if (p[1] - p[0] < 0.3) continue;
      // the outermost wall of that storey facing this way that the opening falls on
      let best: { b: Block; c: number; run: [number, number] } | null = null;
      for (const b of floors[f]) for (const run of outside(b, floors[f], side)) {
        if (Math.min(p[1], run[1]) - Math.max(p[0], run[0]) < 0.2) continue;
        const c = lineOf(b, side);
        if (!best || outer(c, best.c)) best = { b, c, run };
      }
      // the garage door is drawn with the garage block
      if (!best || best.b[side] === "garage") continue;
      const h = heights[f] ?? 3.2;
      const at: [number, number] = [r2(Math.max(p[0], best.run[0] + 0.05)), r2(Math.min(p[1], best.run[1] - 0.05))];
      if (at[1] - at[0] < 0.3) continue;
      const sill = Math.max(0, Math.min(o.sill || 0, h - 0.5)), head = Math.max(sill + 0.4, Math.min(o.head || h - 0.4, h - 0.05));
      const t = o.kind === "door" ? "door" : o.kind === "window" ? undefined : "glassdoor";
      out.push({ c: best.c, f, side, at, y: [r2(sill), r2(head)], ...(t ? { t } : {}) });
    }
  });
  return { openings: [...planOpenings.filter((o) => !covered.has(o.side)), ...out], fromElevations: [...covered] };
}

/** Clear height of each storey from the finished levels: up to the next storey's floor, less the slab. Levels past
 *  the top storey (parapets, the roof's top) only give the top storey its height. */
export function storeyLevels(bases: number[], heights: number[], n: number, slab = 0.3) {
  const b = [...bases].filter(Number.isFinite).sort((x, y) => x - y);
  const keep = b.slice(0, Math.max(1, n));
  const hs = keep.map((x, i) => {
    const next = b[i + 1];
    if (next !== undefined && next - x > 1.8) return r2(next - x - slab);
    const read = heights[i];
    return read > 1.8 && read < 6 ? r2(read) : 3.2;
  });
  return { bases: keep.map(r2), heights: hs, slab };
}

/** Once the plot is known, the garage door goes on the garage's side that faces a road. */
export function garageToRoad(floors: Block[][], plot: number[][], edges: { kind?: string }[]): Block[][] {
  if (!garageSideOf(floors) || plot.length < 3) return floors;
  const segDist = (px: number, py: number, a: number[], c: number[]) => {
    const dx = c[0] - a[0], dy = c[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)) : 0;
    return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
  };
  const toRoad = ([px, py]: [number, number]) => Math.min(Infinity, ...plot.flatMap((a, k) => (edges[k]?.kind === "road" ? [segDist(px, py, a, plot[(k + 1) % plot.length])] : [])));
  const mid = (b: Block, s: Side): [number, number] => (s === "top" ? [(b.r[0] + b.r[1]) / 2, b.r[2]] : s === "bottom" ? [(b.r[0] + b.r[1]) / 2, b.r[3]] : s === "left" ? [b.r[0], (b.r[2] + b.r[3]) / 2] : [b.r[1], (b.r[2] + b.r[3]) / 2]);
  const out = floors.map((f) => f.map((b) => ({ ...b })));
  for (const b of out[0]) {
    const now = SIDES.find((s) => b[s] === "garage");
    if (!now) continue;
    const options = SIDES.filter((s) => outside(b, out[0], s).reduce((n, [x, y]) => n + y - x, 0) > 2.4).sort((p, q) => toRoad(mid(b, p)) - toRoad(mid(b, q)));
    const best = options[0];
    if (best && best !== now && toRoad(mid(b, best)) < toRoad(mid(b, now)) - 2) { delete b[now]; b[best] = "garage"; }
  }
  return out;
}
