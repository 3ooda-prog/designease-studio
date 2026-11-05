// Zoning rules a plot is drawn against in the discovery meeting: how much of it may be built on, how many floors and
// how high, and how far from the boundaries. Rules are kept per country, so launching somewhere new is a matter of
// adding its classes here. Figures are indicative: the planning authority's map for the plot has the final word, and
// the zoning page says so.

// residential plots, commercial and investment plots (shops, showrooms, offices, apartment blocks), and industrial or
// special areas; the zoning page and the new-project question filter by these
export type ZoneGroup = "residential" | "commercial" | "industrial";
export const GROUP_LABEL: Record<ZoneGroup, string> = { residential: "Residential", commercial: "Commercial and investment", industrial: "Industrial and special" };

export type ZoneRule = {
  code: string;
  group: ZoneGroup;
  name: string;
  uses: string;
  totalPct: number; // building percentage: all floors' area against the plot's, in %
  floorPct: number; // the most any one floor may cover, in %
  floors: number; // 0: no fixed cap
  height: number; // metres; 0: no fixed cap
  caseByCase?: boolean; // figures set by the authority for each project
  minPlot?: number; // m²
  setbacks: { front: number; side: number; rear: number }; // metres; 0 builds on the boundary
  greenPct?: number; // share of the plot kept for planting, paving and paths
  notes?: string[];
};

export type Country = { code: string; name: string; authority: string; source: string; zones: ZoneRule[] };

export const COUNTRIES: Country[] = [
  {
    code: "BH", name: "Bahrain", authority: "Urban Planning and Development Authority (UPDA)",
    source: "Decree 93 of 2023 and the Benayat building permit guide, as summarised for guidance",
    zones: [
      { code: "RA", group: "residential", name: "Private residential A", uses: "Detached villas, no flats", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 300, setbacks: { front: 3, side: 2, rear: 2 },
        notes: ["The front setback drops to 2 m on a road 20 m wide or more."] },
      { code: "RB", group: "residential", name: "Private residential B", uses: "Detached or connected houses", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 300, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "RHA", group: "residential", name: "Connected residential A", uses: "Semi-detached, connected or terraced houses", totalPct: 210, floorPct: 70, floors: 3, height: 15, minPlot: 160, setbacks: { front: 3, side: 0, rear: 2 } },
      { code: "RHB", group: "residential", name: "Connected residential B", uses: "Row houses and townhouses", totalPct: 300, floorPct: 100, floors: 3, height: 15, minPlot: 200, setbacks: { front: 0, side: 0, rear: 0 } },
      { code: "RG", group: "residential", name: "Garden residential", uses: "Villas on large plots with gardens", totalPct: 70, floorPct: 60, floors: 2, height: 12, minPlot: 1500, setbacks: { front: 5, side: 3, rear: 3 }, greenPct: 15 },
      { code: "RB**", group: "residential", name: "Private residential B with commercial frontage", uses: "Houses with a commercial ground-floor front", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 300, setbacks: { front: 3, side: 2, rear: 2 } },
      // commercial and investment
      { code: "COM", group: "commercial", name: "Commercial showrooms", uses: "Car, furniture and large-format showrooms and retail", totalPct: 300, floorPct: 60, floors: 5, height: 25, minPlot: 1000, setbacks: { front: 6, side: 3, rear: 3 },
        notes: ["The front setback is 3 m where the street side has no shop front."] },
      { code: "CB", group: "commercial", name: "Commercial blocks", uses: "Shops and commercial units, ground floor and mezzanine", totalPct: 60, floorPct: 60, floors: 2, height: 7.5, setbacks: { front: 6, side: 2, rear: 2 },
        notes: ["A ground floor with a mezzanine counts as the two floors."] },
      { code: "B3", group: "commercial", name: "Apartment blocks, 3 floors", uses: "Apartment buildings", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 450, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "B3*", group: "commercial", name: "Apartment blocks, 3 floors, with shops", uses: "Apartments over a commercial ground floor", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 450, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "B4", group: "commercial", name: "Apartment blocks, 4 floors", uses: "Apartment buildings", totalPct: 240, floorPct: 60, floors: 4, height: 20, minPlot: 600, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "B4*", group: "commercial", name: "Apartment blocks, 4 floors, with shops", uses: "Apartments over a commercial ground floor", totalPct: 240, floorPct: 60, floors: 4, height: 20, minPlot: 600, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "BR5", group: "commercial", name: "Connected buildings", uses: "Connected buildings sharing walls", totalPct: 500, floorPct: 100, floors: 5, height: 25, minPlot: 600, setbacks: { front: 0, side: 0, rear: 0 } },
      { code: "BD-6", group: "commercial", name: "Investment apartment blocks D", uses: "Apartment and investment buildings", totalPct: 360, floorPct: 60, floors: 6, height: 30, minPlot: 800, setbacks: { front: 0, side: 3, rear: 3 } },
      { code: "BC-10", group: "commercial", name: "Investment apartment blocks C", uses: "Apartment and investment buildings", totalPct: 600, floorPct: 60, floors: 10, height: 50, minPlot: 1200, setbacks: { front: 0, side: 3.5, rear: 5 } },
      { code: "B-C*", group: "commercial", name: "Investment buildings C, with shops", uses: "Investment buildings over a commercial ground floor", totalPct: 600, floorPct: 60, floors: 10, height: 50, minPlot: 1200, setbacks: { front: 0, side: 3.5, rear: 5 } },
      { code: "BB-20", group: "commercial", name: "Investment apartment blocks B", uses: "Towers and investment buildings", totalPct: 750, floorPct: 60, floors: 0, height: 0, minPlot: 1500, setbacks: { front: 0, side: 4.5, rear: 6 } },
      { code: "BA-O", group: "commercial", name: "Investment apartment blocks A", uses: "Towers and investment buildings", totalPct: 1200, floorPct: 60, floors: 0, height: 0, minPlot: 2000, setbacks: { front: 0, side: 6, rear: 6 } },
      // industrial and special
      { code: "LD", group: "industrial", name: "Light industry", uses: "Workshops, small factories and their stores", totalPct: 240, floorPct: 60, floors: 4, height: 24, minPlot: 1000, setbacks: { front: 6, side: 4, rear: 4 }, notes: ["Housing on the plot is capped at 120%."] },
      { code: "WS", group: "industrial", name: "Workshops and maintenance", uses: "Vehicle repair and maintenance workshops", totalPct: 240, floorPct: 60, floors: 4, height: 24, minPlot: 450, setbacks: { front: 6, side: 2, rear: 2 }, notes: ["Housing on the plot is capped at 120%."] },
      { code: "ST", group: "industrial", name: "Warehouses and storage", uses: "Warehouses and stores", totalPct: 180, floorPct: 60, floors: 3, height: 18, setbacks: { front: 6, side: 3, rear: 3 }, notes: ["Offices are capped at 20% of the plot."] },
      { code: "S", group: "industrial", name: "Service areas", uses: "Logistics, warehousing and utility centres", totalPct: 180, floorPct: 60, floors: 3, height: 18, minPlot: 280, setbacks: { front: 6, side: 0, rear: 2 }, notes: ["Worker housing is capped at 90%."] },
      { code: "DB", group: "industrial", name: "Industrial projects B", uses: "Light to medium production", totalPct: 240, floorPct: 60, floors: 4, height: 24, setbacks: { front: 6, side: 4, rear: 4 } },
      { code: "AG", group: "industrial", name: "Agricultural", uses: "Farms, greenhouses and agricultural business", totalPct: 90, floorPct: 30, floors: 2, height: 7.5, minPlot: 6000, setbacks: { front: 3, side: 3, rear: 3 }, notes: ["The front setback runs 3 to 10 m depending on the structure."] },
      { code: "SP", group: "industrial", name: "Special project", uses: "Mixed use, approved project by project", totalPct: 0, floorPct: 0, floors: 0, height: 0, setbacks: { front: 0, side: 0, rear: 0 }, caseByCase: true },
    ],
  },
];

// notes that hold for residential plots
export const COMMON_NOTES = [
  "Ground-floor services (a store, generator or pump room) up to 5% of the plot and 25 m² may sit on one side boundary, up to 4 m high, outside the building percentage.",
  "A lift in a setback is allowed and not counted in the building percentage.",
];

export const countryOf = (code?: string | null) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

export const CASE_BY_CASE_NOTE = "The planning authority sets this class's figures project by project: ask for them before the 2Ds.";

// The zoning code out of what a deed or the designer wrote, e.g. "RA, private residential A" → RA; the longest code
// that fits wins, so B3* is not read as B3
const esc = (c: string) => c.replace(/[*+?^$()[\]{}|.\\-]/g, (m) => `\\${m}`);
export function zoneCode(landClass?: string | null, country?: string | null) {
  const text = String(landClass ?? "").toUpperCase();
  const codes = countryOf(country).zones.map((z) => z.code).sort((x, y) => y.length - x.length);
  return codes.find((c) => new RegExp(`(^|[^A-Z0-9*-])${esc(c)}(?![A-Z0-9*-])`).test(text)) ?? null;
}

export function ruleFor(landClass?: string | null, country?: string | null): ZoneRule | null {
  const code = zoneCode(landClass, country);
  return code ? countryOf(country).zones.find((z) => z.code === code) ?? null : null;
}

export const zoneLabel = (z: ZoneRule) => `${z.code}, ${z.name[0].toLowerCase()}${z.name.slice(1)}`;

// What a layout comes to against the rule: footprint and floor areas, and where it goes over.
export type Massing = { w: number; d: number; x: number; y: number; floors: number; h: number; name: string };
export function checkAgainst(rule: ZoneRule | null, plotArea: number, buildings: Massing[]) {
  const footprint = buildings.reduce((s, b) => s + b.w * b.d, 0);
  const gfa = buildings.reduce((s, b) => s + b.w * b.d * Math.max(1, b.floors), 0);
  const issues: string[] = [];
  if (rule && !rule.caseByCase && plotArea > 0) {
    const cov = (footprint / plotArea) * 100, tot = (gfa / plotArea) * 100;
    if (cov > rule.floorPct + 0.05) issues.push(`The ground floor covers ${Math.round(cov)}% of the plot; ${rule.code} allows ${rule.floorPct}%.`);
    if (tot > rule.totalPct + 0.05) issues.push(`All floors come to ${Math.round(tot)}% of the plot; ${rule.code} allows ${rule.totalPct}%.`);
    for (const b of buildings) {
      if (rule.floors && b.floors > rule.floors) issues.push(`${b.name} has ${b.floors} floors; ${rule.code} allows ${rule.floors}.`);
      if (rule.height && b.h * Math.max(1, b.floors) > rule.height + 0.01) issues.push(`${b.name} stands ${Math.round(b.h * b.floors * 10) / 10} m; ${rule.code} allows ${rule.height} m.`);
    }
    if (rule.minPlot && plotArea < rule.minPlot) issues.push(`The plot is ${Math.round(plotArea)} m², under the ${rule.minPlot} m² ${rule.code} asks for a new plot.`);
  }
  return { footprint, gfa, coverPct: plotArea ? (footprint / plotArea) * 100 : 0, totalPct: plotArea ? (gfa / plotArea) * 100 : 0, issues };
}

// which group to show first: from the zone already known, else from the kind of building
export function groupFor(rule: ZoneRule | null, buildingType?: string | null): ZoneGroup {
  if (rule) return rule.group;
  if (/warehouse|factory|workshop|industrial|farm/i.test(buildingType ?? "")) return "industrial";
  if (/commercial|retail|shop|showroom|office|apartment|mixed|hotel|tower/i.test(buildingType ?? "")) return "commercial";
  return "residential";
}

// ---- setbacks on the plot's real outline ----
// An outline is a list of [x, y] corners in metres, y down the sheet. Each edge moves inward by its own setback: the
// front on the road side, the rear opposite, the sides between, so a slanted or many-sided plot keeps its shape.
export type Pt = [number, number];
export type RoadSide = "top" | "bottom" | "left" | "right";
const ROAD_DIR: Record<RoadSide, Pt> = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };

const signedArea = (p: Pt[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

// which setback an edge takes, from which way it faces
export function edgeKind(a: Pt, b: Pt, poly: Pt[], road: RoadSide): "front" | "side" | "rear" {
  const cw = signedArea(poly) > 0; // y down: positive area runs clockwise on screen
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const n: Pt = cw ? [dy / L, -dx / L] : [-dy / L, dx / L]; // outward normal
  const r = ROAD_DIR[road], dot = n[0] * r[0] + n[1] * r[1];
  return dot > 0.7 ? "front" : dot < -0.7 ? "rear" : "side";
}

export function insetPolygon(poly: Pt[], road: RoadSide, s: { front: number; side: number; rear: number }): Pt[] {
  const n = poly.length;
  if (n < 3) return poly;
  const cw = signedArea(poly) > 0;
  // each edge as a line moved inward by its distance
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const inward: Pt = cw ? [-dy / L, dx / L] : [dy / L, -dx / L];
    const d = s[edgeKind(a, b, poly, road)];
    return { p: [a[0] + inward[0] * d, a[1] + inward[1] * d] as Pt, v: [dx, dy] as Pt };
  });
  // corners where neighbouring moved edges meet; nearly straight joins keep the moved corner. A short edge can turn
  // inside out once moved in (its two corners cross over): it is dropped and its neighbours meet instead.
  type Line = { p: Pt; v: Pt };
  const meet = (A: Line, B: Line): Pt => {
    const cross = A.v[0] * B.v[1] - A.v[1] * B.v[0];
    if (Math.abs(cross) < 1e-6 * Math.hypot(...A.v) * Math.hypot(...B.v)) return B.p;
    const t = ((B.p[0] - A.p[0]) * B.v[1] - (B.p[1] - A.p[1]) * B.v[0]) / cross;
    return [A.p[0] + A.v[0] * t, A.p[1] + A.v[1] * t];
  };
  let ls: Line[] = lines;
  for (let pass = 0; pass < n && ls.length > 3; pass++) {
    const pts = ls.map((_, i) => meet(ls[(i - 1 + ls.length) % ls.length], ls[i]));
    const flipped = ls.findIndex((l, i) => { const q = pts[(i + 1) % ls.length], p = pts[i]; return (q[0] - p[0]) * l.v[0] + (q[1] - p[1]) * l.v[1] <= 0; });
    if (flipped < 0) return pts;
    ls = ls.filter((_, i) => i !== flipped);
  }
  return ls.map((_, i) => meet(ls[(i - 1 + ls.length) % ls.length], ls[i]));
}

export function pointIn(poly: Pt[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// a block sits inside an outline when its corners and edge midpoints do (a hair in from its edges, so a block built
// right on the line still counts)
export function boxInside(poly: Pt[], x: number, y: number, w: number, d: number) {
  const e = 0.02, x0 = x + e, x1 = x + w - e, y0 = y + e, y1 = y + d - e, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [mx, y0], [x1, my], [mx, y1], [x0, my]] as Pt[]).every(([px, py]) => pointIn(poly, px, py));
}
