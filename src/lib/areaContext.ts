import { bearingOf, compass, sunAt, SEASONS, toLocal, type LatLng } from "@/lib/geo";

// The block around a project, from OpenStreetMap: building outlines with heights, roads with their names and
// class, in metres around the project's point. Read once and kept on the project (projects.context), so the
// public map servers are asked only when someone refreshes it.

export type AreaBuilding = { id: number; pts: [number, number][]; h: number; levels: number | null; name: string | null; kind: string; estimated: boolean; contains: boolean };
export type AreaRoad = { id: number; pts: [number, number][]; name: string | null; kind: string; width: number };
export type AreaNote = { topic: "frontage" | "sun" | "wind" | "neighbours" | "unit" | "data"; text: string };
export type AreaContext = {
  origin: LatLng; radius: number; fetchedAt: string; source: string;
  buildings: AreaBuilding[]; roads: AreaRoad[];
  unit?: { x: number; y: number } | null;   // where the unit sits, placed by hand on a building outline
  notes: AreaNote[];
};

const SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
// carriageway widths in metres by road class, for drawing and for how much traffic a side faces
const ROAD_W: Record<string, number> = { motorway: 22, trunk: 18, primary: 14, secondary: 12, tertiary: 10, unclassified: 7, residential: 7, service: 5, living_street: 5, pedestrian: 4, footway: 2, path: 2, cycleway: 2 };
const BUSY = ["motorway", "trunk", "primary", "secondary", "tertiary"];

type OsmWay = { type: "way"; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };

// The public servers are often busy, so all are asked at once and the first good answer wins; the rest are cancelled.
async function overpass(query: string) {
  const stop = new AbortController();
  const ask = async (url: string) => {
    const r = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), headers: { "user-agent": "DesignEase-Studio/1.0 (site analysis)" }, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(45000)]) });
    if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
    const json = (await r.json()) as { elements: OsmWay[] };
    return { json, url };
  };
  try {
    const won = await Promise.any(SERVERS.map(ask));
    stop.abort();
    return won;
  } catch {
    throw new Error("The map data servers are busy. Try again in a minute.");
  }
}

const inside = (pts: [number, number][], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// nearest point of a polyline to (x, y)
function nearest(pts: [number, number][], x: number, y: number) {
  let best = { d: Infinity, x: 0, y: 0 };
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px - x, py - y);
    if (d < best.d) best = { d, x: px, y: py };
  }
  return best;
}

function height(tags: Record<string, string>) {
  const lv = Number(tags["building:levels"]);
  const h = Number(String(tags.height ?? "").replace(/[^\d.]/g, ""));
  if (h > 0) return { h, levels: lv > 0 ? lv : null, estimated: false };
  if (lv > 0) return { h: lv * 3.3, levels: lv, estimated: false };
  const k = tags.building;
  const guess = ["apartments", "hotel", "office"].includes(k) ? 6 : ["commercial", "retail", "mall", "supermarket"].includes(k) || tags.shop ? 3 : ["garage", "shed", "roof", "kiosk"].includes(k) ? 1 : 2;
  return { h: guess * 3.3, levels: null, estimated: true };
}

export async function readArea(origin: LatLng, radius = 160): Promise<Omit<AreaContext, "notes" | "unit">> {
  const at = `${origin.lat},${origin.lng}`;
  const { json, url } = await overpass(`[out:json][timeout:25];(way(around:${radius},${at})[building];way(around:${radius + 60},${at})[highway];);out tags geom;`);
  const local = (g: { lat: number; lon: number }[]) => g.map((p) => { const q = toLocal(origin, { lat: p.lat, lng: p.lon }); return [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10] as [number, number]; });
  const buildings: AreaBuilding[] = [], roads: AreaRoad[] = [];
  for (const w of json.elements) {
    if (!w.geometry?.length || !w.tags) continue;
    if (w.tags.building) {
      const pts = local(w.geometry);
      buildings.push({ id: w.id, pts, ...height(w.tags), name: w.tags.name ?? w.tags["name:en"] ?? null, kind: w.tags.building === "yes" ? (w.tags.shop ? "retail" : "building") : w.tags.building, contains: inside(pts, 0, 0) });
    } else if (w.tags.highway && ROAD_W[w.tags.highway]) {
      roads.push({ id: w.id, pts: local(w.geometry), name: w.tags["name:en"] ?? w.tags.name ?? (w.tags.ref ? `Road ${w.tags.ref}` : null), kind: w.tags.highway, width: Number(w.tags.width) || ROAD_W[w.tags.highway] });
    }
  }
  return { origin, radius, fetchedAt: new Date().toISOString(), source: `OpenStreetMap contributors via ${new URL(url).hostname}`, buildings, roads };
}

// Plain-language notes for the site analysis, worked out from the area model, the sun and the prevailing wind.
export function analyseArea(a: Omit<AreaContext, "notes">, scope: string): AreaNote[] {
  const notes: AreaNote[] = [];
  const at = a.unit ?? { x: 0, y: 0 };
  const home = a.buildings.find((b) => inside(b.pts, at.x, at.y));

  // frontage: the roads closest to the site, busiest first
  const near = a.roads
    .map((r) => ({ r, n: nearest(r.pts, at.x, at.y) }))
    .filter((x) => x.n.d < 60 && !["footway", "path", "cycleway"].includes(x.r.kind))
    .sort((p, q) => p.n.d - q.n.d);
  const seen = new Set<string>();
  const fronts = near.filter((x) => { const k = x.r.name ?? x.r.kind; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  fronts.forEach((x, i) => {
    const side = compass(bearingOf(x.n.x - at.x, x.n.y - at.y));
    const busy = BUSY.includes(x.r.kind);
    notes.push({ topic: "frontage", text: `${x.r.name ?? `A ${x.r.kind} road`} runs ${Math.round(x.n.d)} m to the ${side}${busy ? ", a through road: expect traffic noise and the most passers-by on that side" : ", a local road: quieter"}.${i === 0 && scope !== "interior" ? " This is the likely entrance side." : ""}` });
  });
  if (!fronts.length) notes.push({ topic: "frontage", text: "No mapped road within 60 m; check access on site." });

  // neighbours: which sides are built up close, which are open
  const sides: Record<string, number> = {};
  for (const b of a.buildings) {
    if (b === home) continue;
    const n = nearest([...b.pts, b.pts[0]], at.x, at.y);
    if (n.d < 25) { const s = compass(bearingOf(n.x - at.x, n.y - at.y)); sides[s] = Math.max(sides[s] ?? 0, b.h); }
  }
  const roadSides = new Set(fronts.map((x) => compass(bearingOf(x.n.x - at.x, x.n.y - at.y))));
  // a shared pin often lands on the street; for a unit in a block the sides only mean something once it is placed
  const placed = !!home || !!a.unit || scope !== "interior";
  if (a.buildings.length && !placed) {
    notes.push({ topic: "neighbours", text: "The pin sits outside the mapped buildings, so which sides are built up isn't known yet. Place the unit to read them." });
  } else if (a.buildings.length) {
    const open = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"].filter((s) => !sides[s] && !roadSides.has(s));
    const built = Object.entries(sides).map(([s, h]) => `${s} (about ${Math.round(h)} m high)`);
    if (built.length) notes.push({ topic: "neighbours", text: `Close neighbours to the ${built.join(", ")}.` });
    if (open.length) notes.push({ topic: "neighbours", text: `Open, undisturbed sides: ${open.join(", ")}. Good for views and large windows, with privacy.` });
  } else {
    notes.push({ topic: "data", text: "No neighbouring buildings are mapped here yet, only roads. Add neighbours from the title deed or site visit before relying on the open-side notes." });
  }

  // sun at this latitude
  const s = sunAt(a.origin.lat, SEASONS.summer, 12), w = sunAt(a.origin.lat, SEASONS.winter, 12);
  const rise = sunAt(a.origin.lat, SEASONS.summer, 6), set = sunAt(a.origin.lat, SEASONS.summer, 18);
  notes.push({ topic: "sun", text: `In June the sun rises in the ${compass(rise.az)}, stands almost overhead at noon (${Math.round(s.alt)}°) and sets in the ${compass(set.az)}. West and south-west faces take the hardest afternoon heat from May to September; keep glazing there small or deeply shaded.` });
  notes.push({ topic: "sun", text: `In December the noon sun is low in the south (${Math.round(w.alt)}°), welcome in winter. North and north-east faces get the least direct sun all year, so they suit big windows and the best views.` });
  notes.push({ topic: "wind", text: "The shamal blows from the north-west for much of the year: openings on that side bring breeze in the cooler months, and dust when it is strong." });

  if (scope === "interior") {
    if (home) notes.push({ topic: "unit", text: `The project sits inside ${home.name ?? `a mapped ${home.kind} building`}${home.levels ? ` of ${home.levels} storeys` : ""}. ${a.unit ? "" : "Place the unit on its outline to read its own frontage."}` });
    else notes.push({ topic: "unit", text: "The point isn't inside a mapped building. Place the unit where it sits to read its frontage." });
  }
  return notes;
}
