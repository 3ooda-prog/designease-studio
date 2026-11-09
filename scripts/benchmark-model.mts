// Scores a project's 3D model against a reference model (Janabiyah, modelled by hand from its drawing set).
// Usage: npx tsx --tsconfig tsconfig.json scripts/benchmark-model.mts reference.json candidate.json
// Each file holds a site: { plot, floors, levels, openings, balconies }. A candidate can instead hold
// { drawings: [storeys as read], elevations: [...] } and is built here the way the reader builds it.
import { readFileSync } from "node:fs";
import { buildPlan } from "@/lib/readDocument";
import { composeFacade, garageToRoad, storeyLevels, type Block, type FacadeOpening } from "@/lib/cleanPlan";

type Site = { plot: number[][]; floors: Block[][]; levels: { bases: number[]; heights: number[] }; openings: FacadeOpening[]; balconies: { r: number[]; floor: number }[] };

const load = (p: string): Site => {
  const j = JSON.parse(readFileSync(p, "utf8"));
  if (!j.drawings) return j;
  const built = buildPlan(j.drawings)!;
  const levels = j.levels?.bases?.length >= built.floors.length ? storeyLevels(j.levels.bases, j.levels.heights ?? [], built.floors.length) : built.levels;
  // with a plot that isn't a guess (edges given), the garage door turns to the road as the reader does
  const floors = j.edges ? garageToRoad(built.floors, j.plot, j.edges) : built.floors;
  const { openings } = composeFacade(floors, built.facade, j.elevations ?? [], levels.heights);
  return { plot: j.plot ?? [], floors, levels, openings, balconies: built.balconies };
};

// area overlap on a 10 cm grid
const STEP = 0.1;
const inPoly = (x: number, y: number, poly: number[][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const iou = (a: (x: number, y: number) => boolean, b: (x: number, y: number) => boolean, box: number[]) => {
  let i = 0, u = 0;
  for (let x = box[0]; x < box[1]; x += STEP) for (let y = box[2]; y < box[3]; y += STEP) {
    const p = a(x + STEP / 2, y + STEP / 2), q = b(x + STEP / 2, y + STEP / 2);
    if (p && q) i++; if (p || q) u++;
  }
  return u ? i / u : 1;
};
const inBlocks = (bs: Block[]) => (x: number, y: number) => bs.some((b) => x > b.r[0] && x < b.r[1] && y > b.r[2] && y < b.r[3]);
const pct = (n: number) => `${Math.round(n * 100)}%`;

const ref = load(process.argv[2]), cand = load(process.argv[3]);
const BOX = [-2, 36, -8, 30];
const rows: [string, string, number][] = [];

rows.push(["Plot outline overlap", ref.plot?.length && cand.plot?.length ? pct(iou((x, y) => inPoly(x, y, ref.plot), (x, y) => inPoly(x, y, cand.plot), BOX)) : "no plot", ref.plot?.length && cand.plot?.length ? iou((x, y) => inPoly(x, y, ref.plot), (x, y) => inPoly(x, y, cand.plot), BOX) : 0]);
rows.push(["Storeys", `${cand.floors.length} of ${ref.floors.length}`, Math.min(cand.floors.length, ref.floors.length) / ref.floors.length]);
ref.floors.forEach((f, i) => {
  const s = cand.floors[i] ? iou(inBlocks(f), inBlocks(cand.floors[i]), BOX) : 0;
  rows.push([`Storey ${i} footprint overlap`, `${pct(s)} (${cand.floors[i]?.length ?? 0} blocks, reference ${f.length})`, s]);
});
const lv = ref.levels.bases.map((b, i) => (cand.levels.bases[i] === undefined ? 0 : Math.max(0, 1 - Math.abs(cand.levels.bases[i] - b) / 0.5)));
rows.push(["Floor levels", `${cand.levels.bases.join(", ")} against ${ref.levels.bases.join(", ")}`, lv.reduce((a, b) => a + b, 0) / lv.length]);
const hs = ref.levels.heights.map((h, i) => (cand.levels.heights[i] === undefined ? 0 : Math.max(0, 1 - Math.abs(cand.levels.heights[i] - h) / 0.5)));
rows.push(["Clear heights", `${cand.levels.heights.join(", ")} against ${ref.levels.heights.join(", ")}`, hs.reduce((a, b) => a + b, 0) / hs.length]);
// openings: a reference opening is found when the candidate has one on the same storey and side, on a wall within
// 0.5 m, overlapping it along the wall
const found = (o: FacadeOpening, list: FacadeOpening[]) => list.some((q) => q.f === o.f && q.side === o.side && Math.abs(q.c - o.c) < 0.5 && Math.min(q.at[1], o.at[1]) - Math.max(q.at[0], o.at[0]) > 0.1);
const recall = ref.openings.filter((o) => found(o, cand.openings)).length / Math.max(1, ref.openings.length);
const precision = cand.openings.length ? cand.openings.filter((o) => found(o, ref.openings)).length / cand.openings.length : 0;
rows.push(["Windows and doors found", `${pct(recall)} of ${ref.openings.length} (candidate has ${cand.openings.length}, ${pct(precision)} of them right)`, recall]);
for (const side of ["top", "bottom", "left", "right"]) {
  const r = ref.openings.filter((o) => o.side === side);
  const c = r.filter((o) => found(o, cand.openings)).length;
  rows.push([`  ${side} side`, `${c} of ${r.length}`, r.length ? c / r.length : 1]);
}
const gside = (fs: Block[][]) => (fs[0] ?? []).flatMap((b) => (["top", "bottom", "left", "right"] as const).filter((s) => b[s] === "garage"))[0] ?? "none";
rows.push(["Garage door side", `${gside(cand.floors)} against ${gside(ref.floors)}`, gside(cand.floors) === gside(ref.floors) ? 1 : 0]);
rows.push(["Balconies", `${cand.balconies.length} against ${ref.balconies.length}`, Math.min(cand.balconies.length, ref.balconies.length) / Math.max(1, ref.balconies.length)]);

const w = Math.max(...rows.map((r) => r[0].length));
for (const [k, v] of rows) console.log(`${k.padEnd(w)}  ${v}`);
const main = rows.filter((r) => !r[0].startsWith("  "));
console.log(`\nOverall ${pct(main.reduce((a, r) => a + r[2], 0) / main.length)}`);
