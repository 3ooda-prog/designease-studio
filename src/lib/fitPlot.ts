// Puts a surveyed plot outline and the floor plans in the same frame. A cadastral plan or title deed gives the plot
// from its own first corner (and sometimes north the other way up); the floor plans have their own origin. The
// outline is turned (and mirrored when the drawings were read the other way up) and moved until the ground floor
// sits inside it, as tight to the boundary as the drawings allow. Upper storeys read from another sheet are lined
// up on the ground floor by their stair, which stacks on every storey.

type Pt = [number, number];
type Rect = [number, number, number, number]; // x0, x1, y0, y1

const inside = (p: Pt, poly: Pt[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const edgeDist = (p: Pt, poly: Pt[]) => Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])));
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Fits a surveyed outline around the ground floor. Returns the outline in the plan's frame (sides stay in the same
 *  order) or null when the building fits no way round. */
export function fitPlot(points: number[][], groundRooms: { r: Rect; type: string }[], sides: { kind: string }[] = []): { points: Pt[]; mirrored: boolean; clearance: number; ambiguous: boolean } | null {
  const ground = groundRooms.map((g) => g.r);
  // the garage and the entrance open onto a road
  const front = groundRooms.filter((g) => /garage|parking|entry|carport/.test(g.type)).map((g) => [(g.r[0] + g.r[1]) / 2, (g.r[2] + g.r[3]) / 2, g.r] as const);
  const pts = points.filter((p) => p.length === 2 && p.every(Number.isFinite)) as Pt[];
  if (pts.length < 3 || !ground.length) return null;
  // sample points along every room's edges, so a room poking past a slanted boundary is caught
  const samples: Pt[] = [];
  for (const [x0, x1, y0, y1] of ground) {
    const n = (a: number, b: number) => Math.max(1, Math.ceil(Math.abs(b - a) / 1.5));
    for (let k = 0; k <= n(x0, x1); k++) { const x = x0 + ((x1 - x0) * k) / n(x0, x1); samples.push([x, y0], [x, y1]); }
    for (let k = 0; k <= n(y0, y1); k++) { const y = y0 + ((y1 - y0) * k) / n(y0, y1); samples.push([x0, y], [x1, y]); }
  }
  const fx0 = Math.min(...ground.map((r) => r[0])), fx1 = Math.max(...ground.map((r) => r[1]));
  const fy0 = Math.min(...ground.map((r) => r[2])), fy1 = Math.max(...ground.map((r) => r[3]));
  const box: Pt[] = [[fx0, fy0], [fx1, fy0], [fx1, fy1], [fx0, fy1]];

  type Cand = { points: Pt[]; mirrored: boolean; clearance: number; score: number };
  const bestOf: Record<"plain" | "mirrored", Cand | null> = { plain: null, mirrored: null };
  // one placement of the outline: null when the ground floor doesn't fit inside it
  const score = (rot: Pt[], tx: number, ty: number, mirrored: boolean): Cand | null => {
    const poly = rot.map(([x, y]) => [x + tx, y + ty] as Pt);
    let clear = Infinity;
    for (const p of samples) {
      const d = edgeDist(p, poly), inn = inside(p, poly);
      if (!inn && d > 0.15) return null;
      clear = Math.min(clear, inn ? d : -d);
    }
    // how many of the building's four sides sit on the boundary: houses here are built to the side and back lines
    const touch = box.reduce((n, a, i) => { const b = box[(i + 1) % 4], m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return n + (edgeDist(m, poly) < 0.4 ? 1 : 0); }, 0);
    let roadFront = 0;
    for (const [, , fr] of front) {
      const corners: Pt[] = [[fr[0], fr[2]], [fr[1], fr[2]], [fr[1], fr[3]], [fr[0], fr[3]]];
      if (poly.some((a, k) => sides[k]?.kind === "road" && corners.some((c) => segDist(c, a, poly[(k + 1) % poly.length]) < 1.5))) roadFront++;
    }
    return { points: poly, mirrored, clearance: clear, score: roadFront * 25 + touch * 10 - Math.abs(clear) * 0.1 };
  };
  for (const mirrored of [false, true]) {
    const base = mirrored ? pts.map(([x, y]) => [x, -y] as Pt) : pts;
    // the building's walls run parallel to one of the plot's sides
    const angles = new Set<number>();
    base.forEach((a, i) => {
      const b = base[(i + 1) % base.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return;
      const t = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let k = 0; k < 4; k++) angles.add(Math.round(((t + (k * Math.PI) / 2) * 1800) / Math.PI) / 10);
    });
    for (const deg of angles) {
      const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
      const rot = base.map(([x, y]) => [x * c - y * s, x * s + y * c] as Pt);
      const px0 = Math.min(...rot.map((p) => p[0])), px1 = Math.max(...rot.map((p) => p[0]));
      const py0 = Math.min(...rot.map((p) => p[1])), py1 = Math.max(...rot.map((p) => p[1]));
      if (px1 - px0 < fx1 - fx0 - 0.2 || py1 - py0 < fy1 - fy0 - 0.2) continue;
      // move the outline (not the building) so the plan keeps its own coordinates: a coarse pass, then a fine one
      let here: Cand | null = null;
      const lo = [fx1 - px1 - 0.15, fy1 - py1 - 0.15], hi = [fx0 - px0 + 0.15, fy0 - py0 + 0.15];
      for (let tx = lo[0]; tx <= hi[0]; tx += 0.3) for (let ty = lo[1]; ty <= hi[1]; ty += 0.3) {
        const x = score(rot, tx, ty, mirrored); if (x && (!here || x.score > here.score)) here = x;
      }
      if (!here) continue;
      const [cx, cy] = [here.points[0][0] - rot[0][0], here.points[0][1] - rot[0][1]];
      for (let tx = cx - 0.3; tx <= cx + 0.3; tx += 0.05) for (let ty = cy - 0.3; ty <= cy + 0.3; ty += 0.05) {
        const x = score(rot, tx, ty, mirrored); if (x && x.score > here.score) here = x;
      }
      const k = mirrored ? "mirrored" : "plain";
      if (!bestOf[k] || here.score > bestOf[k]!.score) bestOf[k] = here;
    }
  }
  const { plain, mirrored } = bestOf;
  const best = !mirrored || (plain && plain.score >= mirrored.score) ? plain : mirrored;
  if (!best) return null;
  const other = best === plain ? mirrored : plain;
  // the outline as surveyed and its mirror image fit about equally well: the drawings must say which way round it goes
  const ambiguous = !!other && best.score - other.score < 5;
  return { points: best.points.map(([x, y]) => [r2(x), r2(y)] as Pt), mirrored: best.mirrored, clearance: r2(best.clearance), ambiguous };
}

type FloorLike = { name: string; rooms: { name: string; type: string; x0: number; x1: number; y0: number; y1: number }[]; openings?: { x0: number; y0: number; x1: number; y1: number }[] };

/** Lines each storey up on the one below by its stair (or lift), when the two disagree by more than a hand's width:
 *  drawings of different storeys often come from sheets with different origins. */
export function alignStoreys<F extends FloorLike>(floors: F[]): { floors: F[]; moved: string[] } {
  const moved: string[] = [];
  const core = (f: FloorLike) => {
    const s = f.rooms.filter((r) => r.type === "stair" || /stair|lift|elevator/i.test(r.name));
    if (!s.length) return null;
    return [Math.min(...s.map((r) => Math.min(r.x0, r.x1))), Math.max(...s.map((r) => Math.max(r.x0, r.x1))), Math.min(...s.map((r) => Math.min(r.y0, r.y1))), Math.max(...s.map((r) => Math.max(r.y0, r.y1)))] as Rect;
  };
  const out = floors.map((f) => ({ ...f }));
  for (let i = 1; i < out.length; i++) {
    const a = core(out[i - 1]), b = core(out[i]);
    if (!a || !b) continue;
    // same-sized stair: match corners; otherwise match centres
    const sameSize = Math.abs((a[1] - a[0]) - (b[1] - b[0])) < 1 && Math.abs((a[3] - a[2]) - (b[3] - b[2])) < 1;
    const dx = sameSize ? a[0] - b[0] : (a[0] + a[1]) / 2 - (b[0] + b[1]) / 2;
    const dy = sameSize ? a[2] - b[2] : (a[2] + a[3]) / 2 - (b[2] + b[3]) / 2;
    if (Math.hypot(dx, dy) < 0.6) continue;
    out[i] = {
      ...out[i],
      rooms: out[i].rooms.map((r) => ({ ...r, x0: r2(r.x0 + dx), x1: r2(r.x1 + dx), y0: r2(r.y0 + dy), y1: r2(r.y1 + dy) })),
      ...(out[i].openings ? { openings: out[i].openings!.map((o) => ({ ...o, x0: o.x0 + dx, x1: o.x1 + dx, y0: o.y0 + dy, y1: o.y1 + dy })) } : {}),
    };
    moved.push(`${out[i].name} moved ${r2(dx)} m across and ${r2(dy)} m down to stack its stair on the ${out[i - 1].name.toLowerCase()}`);
  }
  return { floors: out, moved };
}
