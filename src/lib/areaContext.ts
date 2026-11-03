import type { SupabaseClient } from "@supabase/supabase-js";
import { bearingOf, boxAround, compass, sunAt, SEASONS, tileOf, toLocal, type LatLng } from "@/lib/geo";

// The block around a project: building outlines with heights and roads with their names and class, in metres around
// the project's point. They come from the studio's shared map (map_buildings, map_roads), which grows as projects
// are added: areas are read from OpenStreetMap once per tile and kept, and buildings the public map lacks are traced
// in by the studio. Where OpenStreetMap has no houses, open satellite-traced footprints (Microsoft Global ML Building
// Footprints, imported once by scripts/import-ml-buildings.mjs, source 'ml') fill in. Places around the site
// (mosques, schools, shops…) are kept too (map_places). A project keeps its own snapshot (projects.context) for the
// view and the analysis.

export type AreaBuilding = { id: string; pts: [number, number][]; h: number; levels: number | null; name: string | null; kind: string; estimated: boolean; contains: boolean; source: "osm" | "traced" | "drawn" | "ml" };
export type AreaRoad = { id: number; pts: [number, number][]; name: string | null; kind: string; width: number };
// a place of interest around the site, in metres from the project's point; d is its distance from that point
export type AreaPlace = { id: string; x: number; y: number; d: number; name: string | null; kind: PlaceKind };
export type AreaNote = { topic: "frontage" | "places" | "sun" | "wind" | "neighbours" | "unit" | "data"; text: string };
export type AreaContext = {
  origin: LatLng; radius: number; fetchedAt: string; source: string;
  buildings: AreaBuilding[]; roads: AreaRoad[];
  places?: AreaPlace[];                     // missing on snapshots made before places were read
  unit?: { x: number; y: number } | null;   // where the unit sits, placed by hand on a building outline
  notes: AreaNote[];
};

const SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
// carriageway widths in metres by road class, for drawing and for how much traffic a side faces
const ROAD_W: Record<string, number> = { motorway: 22, trunk: 18, primary: 14, secondary: 12, tertiary: 10, unclassified: 7, residential: 7, service: 5, living_street: 5, pedestrian: 4, footway: 2, path: 2, cycleway: 2 };
const BUSY = ["motorway", "trunk", "primary", "secondary", "tertiary"];
const STALE_DAYS = 90;

type OsmWay = { type: "node" | "way" | "relation"; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[]; lat?: number; lon?: number; center?: { lat: number; lon: number } };

// Places are read over a wider circle than buildings: a mosque or school 500 m away still shapes the site.
export const PLACE_R = 600;
export const PLACE_KINDS = {
  mosque: "Mosque", worship: "Place of worship", school: "School", clinic: "Clinic", pharmacy: "Pharmacy",
  cafe: "Café", restaurant: "Restaurant", grocery: "Grocery", bakery: "Bakery", salon: "Salon", shop: "Shop",
  bank: "Bank", fuel: "Fuel station", civic: "Public office", park: "Park", gym: "Gym", office: "Office", hotel: "Hotel",
} as const;
export type PlaceKind = keyof typeof PLACE_KINDS;
const SHOPPY: PlaceKind[] = ["cafe", "restaurant", "grocery", "bakery", "salon", "shop", "pharmacy", "bank"];
const AMENITY: Record<string, PlaceKind> = {
  school: "school", kindergarten: "school", childcare: "school", college: "school", university: "school",
  hospital: "clinic", clinic: "clinic", doctors: "clinic", dentist: "clinic", pharmacy: "pharmacy", cafe: "cafe", restaurant: "restaurant",
  fast_food: "restaurant", food_court: "restaurant", bank: "bank", fuel: "fuel", police: "civic", fire_station: "civic", post_office: "civic",
  townhall: "civic", community_centre: "civic", library: "civic",
};

// What a map feature is in the studio's terms, or null for things that don't shape a site (benches, bins, ATMs…).
function placeKind(t: Record<string, string>): { kind: PlaceKind; grp: string } | null {
  const a = t.amenity, name = `${t.name ?? ""} ${t["name:en"] ?? ""}`;
  if (a === "place_of_worship") return { kind: t.religion === "muslim" || /masjid|mosque|jami|مسجد|جامع/i.test(name) ? "mosque" : "worship", grp: "amenity" };
  if (a) return AMENITY[a] ? { kind: AMENITY[a], grp: "amenity" } : null;
  if (t.shop) {
    const s = t.shop;
    const kind: PlaceKind = ["supermarket", "convenience", "greengrocer", "butcher", "general"].includes(s) ? "grocery" : ["bakery", "pastry", "confectionery"].includes(s) ? "bakery" : ["hairdresser", "beauty", "cosmetics", "barber"].includes(s) ? "salon" : "shop";
    return { kind, grp: "shop" };
  }
  if (t.leisure) return ["park", "playground", "garden", "pitch", "sports_centre", "stadium"].includes(t.leisure) ? { kind: "park", grp: "leisure" } : t.leisure === "fitness_centre" ? { kind: "gym", grp: "leisure" } : null;
  if (t.office) return { kind: "office", grp: "office" };
  if (t.tourism) return ["hotel", "guest_house", "apartment", "motel"].includes(t.tourism) ? { kind: "hotel", grp: "tourism" } : null;
  return null;
}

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

export const inside = (pts: [number, number][], x: number, y: number) => {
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

export const boxOf = (pts: { lat: number; lng: number }[]) => ({
  min_lat: Math.min(...pts.map((p) => p.lat)), max_lat: Math.max(...pts.map((p) => p.lat)),
  min_lng: Math.min(...pts.map((p) => p.lng)), max_lng: Math.max(...pts.map((p) => p.lng)),
});

// Reads OpenStreetMap around a point and files what it finds in the shared map.
async function fetchIntoMap(supabase: SupabaseClient, origin: LatLng, radius: number) {
  const at = `${origin.lat},${origin.lng}`;
  const { json, url } = await overpass(`[out:json][timeout:25];(way(around:${radius},${at})[building];way(around:${radius + 60},${at})[highway];);out tags geom;`);
  const now = new Date().toISOString();
  const bRows: Record<string, unknown>[] = [], rRows: Record<string, unknown>[] = [];
  for (const w of json.elements) {
    if (!w.geometry?.length || !w.tags) continue;
    const pts = w.geometry.map((p) => ({ lat: p.lat, lng: p.lon }));
    if (w.tags.building) {
      const h = height(w.tags);
      bRows.push({ source: "osm", osm_id: w.id, name: w.tags.name ?? w.tags["name:en"] ?? null, kind: w.tags.building === "yes" ? (w.tags.shop ? "retail" : "building") : w.tags.building, levels: h.levels, height: h.h, estimated: h.estimated, outline: pts.map((p) => [p.lat, p.lng]), ...boxOf(pts), updated_at: now, added_by: null });
    } else if (w.tags.highway && ROAD_W[w.tags.highway]) {
      rRows.push({ osm_id: w.id, name: w.tags["name:en"] ?? w.tags.name ?? (w.tags.ref ? `Road ${w.tags.ref}` : null), kind: w.tags.highway, width: Number(w.tags.width) || ROAD_W[w.tags.highway], line: pts.map((p) => [p.lat, p.lng]), ...boxOf(pts), updated_at: now });
    }
  }
  for (let i = 0; i < bRows.length; i += 200) { const { error } = await supabase.from("map_buildings").upsert(bRows.slice(i, i + 200), { onConflict: "osm_id" }); if (error) throw error; }
  for (let i = 0; i < rRows.length; i += 200) { const { error } = await supabase.from("map_roads").upsert(rRows.slice(i, i + 200), { onConflict: "osm_id" }); if (error) throw error; }
  return new URL(url).hostname;
}

// Reads the places around a point (mosques, schools, shops…) from OpenStreetMap into the shared map.
async function fetchPlacesIntoMap(supabase: SupabaseClient, origin: LatLng) {
  const at = `${origin.lat},${origin.lng}`;
  const q = ["amenity", "shop", "leisure", "office", "tourism"].map((k) => `nwr(around:${PLACE_R},${at})[${k}];`).join("");
  const { json, url } = await overpass(`[out:json][timeout:25];(${q});out tags center;`);
  const now = new Date().toISOString();
  const rows: Record<string, unknown>[] = [];
  for (const e of json.elements) {
    const p = e.type === "node" ? (e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon } : null) : e.center ?? null;
    const k = e.tags && placeKind(e.tags);
    if (!p || !k || !e.tags) continue;
    rows.push({ osm_id: `${e.type}/${e.id}`, name: e.tags["name:en"] ?? e.tags.name ?? null, kind: k.kind, grp: k.grp, lat: p.lat, lng: p.lon, updated_at: now });
  }
  for (let i = 0; i < rows.length; i += 200) { const { error } = await supabase.from("map_places").upsert(rows.slice(i, i + 200), { onConflict: "osm_id" }); if (error) throw error; }
  return new URL(url).hostname;
}

// The tiles a circle touches.
function tilesAround(origin: LatLng, r: number) {
  const b = boxAround(origin, r), a = tileOf({ lat: b.maxLat, lng: b.minLng }), z = tileOf({ lat: b.minLat, lng: b.maxLng });
  const out: { z: number; x: number; y: number }[] = [];
  for (let x = a.x; x <= z.x; x++) for (let y = a.y; y <= z.y; y++) out.push({ z: 16, x, y });
  return out;
}

export async function readArea(supabase: SupabaseClient, origin: LatLng, radius = 160, refresh = false): Promise<Omit<AreaContext, "notes" | "unit">> {
  // ask the map servers only for an area the shared map hasn't read lately
  // buildings and roads, and places over a wider circle, are each remembered per tile
  const tiles = tilesAround(origin, radius + 60), placeTiles = tilesAround(origin, PLACE_R);
  const all = [...tiles, ...placeTiles];
  const { data: known } = await supabase.from("map_tiles").select("x, y, fetched_at, places_fetched_at").eq("z", 16).in("x", [...new Set(all.map((t) => t.x))]).in("y", [...new Set(all.map((t) => t.y))]);
  const state = new Map((known ?? []).map((t) => [`${t.x}/${t.y}`, { fetched_at: t.fetched_at as string, places_fetched_at: t.places_fetched_at as string | null }]));
  const isFresh = (at: string | null | undefined) => !!at && Date.now() - new Date(at).getTime() < STALE_DAYS * 864e5;
  const needBlocks = refresh || tiles.some((t) => !isFresh(state.get(`${t.x}/${t.y}`)?.fetched_at));
  const needPlaces = refresh || placeTiles.some((t) => !isFresh(state.get(`${t.x}/${t.y}`)?.places_fetched_at));
  let via = "the studio map";
  if (needBlocks || needPlaces) {
    const [hb, hp] = await Promise.all([
      needBlocks ? fetchIntoMap(supabase, origin, radius) : null,
      // places are a bonus: a busy server shouldn't stop the block model
      needPlaces ? fetchPlacesIntoMap(supabase, origin).catch(() => null) : null,
    ]);
    via = hb ?? hp ?? via;
    const now = new Date().toISOString(), touched = new Map<string, { z: number; x: number; y: number; fetched_at: string; places_fetched_at: string | null }>();
    // a tile only read for places keeps an old buildings date, so its buildings are still read when a project lands on it
    for (const t of all) { const s = state.get(`${t.x}/${t.y}`); touched.set(`${t.x}/${t.y}`, { ...t, fetched_at: s?.fetched_at ?? "1970-01-01T00:00:00Z", places_fetched_at: s?.places_fetched_at ?? null }); }
    if (hb) for (const t of tiles) touched.get(`${t.x}/${t.y}`)!.fetched_at = now;
    if (hp) for (const t of placeTiles) touched.get(`${t.x}/${t.y}`)!.places_fetched_at = now;
    await supabase.from("map_tiles").upsert([...touched.values()], { onConflict: "z,x,y" });
  }

  // everything the shared map holds in the box, the studio's own buildings included
  const b = boxAround(origin, radius), rb = boxAround(origin, radius + 60), pb = boxAround(origin, PLACE_R);
  const [{ data: bs, error: be }, { data: rs, error: re }, { data: ps }] = await Promise.all([
    // no building runs more than ~1.3 km north to south (the longest footprint is ~800 m), so bounding min_lat from
    // below too keeps the index scan to the area instead of half the country
    supabase.from("map_buildings").select("id, source, name, kind, levels, height, estimated, outline").gte("min_lat", b.minLat - 0.012).lte("min_lat", b.maxLat).gte("max_lat", b.minLat).lte("min_lng", b.maxLng).gte("max_lng", b.minLng).limit(3000),
    supabase.from("map_roads").select("osm_id, name, kind, width, line").lte("min_lat", rb.maxLat).gte("max_lat", rb.minLat).lte("min_lng", rb.maxLng).gte("max_lng", rb.minLng).limit(2000),
    supabase.from("map_places").select("osm_id, name, kind, lat, lng").gte("lat", pb.minLat).lte("lat", pb.maxLat).gte("lng", pb.minLng).lte("lng", pb.maxLng).limit(1000),
  ]);
  if (be || re) throw be ?? re;
  const local = (g: number[][]) => g.map(([lat, lng]) => { const q = toLocal(origin, { lat, lng }); return [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10] as [number, number]; });
  const all3: AreaBuilding[] = (bs ?? []).map((r) => {
    const pts = local(r.outline as number[][]);
    return { id: r.id, pts, h: Number(r.height), levels: r.levels == null ? null : Number(r.levels), name: r.name, kind: r.kind, estimated: r.estimated, contains: inside(pts, 0, 0), source: r.source };
  });
  // a footprint from the open dataset gives way to an OpenStreetMap or studio outline of the same building
  const mapped = all3.filter((x) => x.source !== "ml");
  const centre = (pts: [number, number][]) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length] as const;
  const buildings = all3.filter((x) => x.source !== "ml" || !mapped.some((m) => { const [mx, my] = centre(m.pts), [cx, cy] = centre(x.pts); return inside(m.pts, cx, cy) || inside(x.pts, mx, my); }));
  const roads: AreaRoad[] = (rs ?? []).map((r) => ({ id: Number(r.osm_id), pts: local(r.line as number[][]), name: r.name, kind: r.kind, width: Number(r.width) }));
  const places: AreaPlace[] = (ps ?? []).map((r) => {
    const q = toLocal(origin, { lat: r.lat, lng: r.lng });
    return { id: r.osm_id, x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10, d: Math.round(Math.hypot(q.x, q.y)), name: r.name, kind: r.kind as PlaceKind };
  }).filter((p) => p.d <= PLACE_R && p.kind in PLACE_KINDS).sort((p, q) => p.d - q.d);
  const added = buildings.filter((x) => x.source === "traced" || x.source === "drawn").length, ml = buildings.filter((x) => x.source === "ml").length;
  const source = [`OpenStreetMap contributors (via ${via})`, ml ? `Microsoft Global ML Building Footprints (${ml} outline${ml > 1 ? "s" : ""}, ODbL)` : "", added ? `${added} building${added > 1 ? "s" : ""} added by the studio` : ""].filter(Boolean).join("; ");
  return { origin, radius, fetchedAt: new Date().toISOString(), source, buildings, roads, places };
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

  // places around: what they mean for noise, traffic and how public each side is
  if (a.places) {
    const ps = a.places.map((p) => ({ ...p, d: Math.round(Math.hypot(p.x - at.x, p.y - at.y)), side: compass(bearingOf(p.x - at.x, p.y - at.y)) })).sort((p, q) => p.d - q.d);
    const called = (p: { name: string | null; kind: PlaceKind }, the = true) => p.name ?? `${the ? "a" : "A"} ${PLACE_KINDS[p.kind].toLowerCase()}`;
    const mosque = ps.find((p) => p.kind === "mosque");
    if (mosque) {
      const close = mosque.d < 120;
      notes.push({ topic: "places", text: `The nearest mosque${mosque.name ? `, ${mosque.name},` : ""} is ${mosque.d} m to the ${mosque.side}. ${close ? "The call to prayer will be clearly heard five times a day: keep bedrooms and quiet rooms off that side, or give them acoustic glazing." : "The call to prayer carries this far, softly."} Expect cars parked along the nearby streets at Friday noon prayers${close ? " and around each prayer time" : ""}.` });
    } else notes.push({ topic: "places", text: `No mosque is mapped within ${PLACE_R} m. There is very likely one nearby; check its direction on site, as it sets where the call to prayer and Friday parking come from.` });
    const schools = ps.filter((p) => p.kind === "school" && p.d < 400);
    if (schools.length) notes.push({ topic: "places", text: `${schools.slice(0, 2).map((s) => `${called(s, false)} ${s.d} m to the ${s.side}`).join(", and ")}: drop-off and pick-up queues on school days, roughly 6:30–7:30 in the morning and 12:30–2:30 at midday.` });
    const shops = ps.filter((p) => SHOPPY.includes(p.kind) && p.d < 200);
    if (shops.length) {
      const kinds = [...new Set(shops.map((s) => PLACE_KINDS[s.kind].toLowerCase()))].slice(0, 4).join(", ");
      const vx = shops.reduce((s, p) => s + (p.x - at.x) / (p.d || 1), 0), vy = shops.reduce((s, p) => s + (p.y - at.y) / (p.d || 1), 0);
      const lean = Math.hypot(vx, vy) > shops.length * 0.4 ? `, mostly to the ${compass(bearingOf(vx, vy))}` : "";
      notes.push({ topic: "places", text: `${shops.length} shop${shops.length > 1 ? "s and services" : " or service"} within 200 m (${kinds})${lean}. ${scope === "interior" ? "A street with passing trade: good for a shopfront, signage and an open, lit frontage." : "That side is busy and public in the evenings: good for a commercial ground floor, less private for a home."}` });
    } else if (ps.length) notes.push({ topic: "places", text: "No shops mapped within 200 m: a quiet, residential setting." });
    const clinic = ps.find((p) => p.kind === "clinic" && p.d < 500), park = ps.find((p) => p.kind === "park" && p.d < 400);
    if (clinic) notes.push({ topic: "places", text: `${called(clinic, false)} is ${clinic.d} m to the ${clinic.side}${clinic.d < 150 ? ", which brings visitor parking to the street" : ""}.` });
    if (park) notes.push({ topic: "places", text: `${called(park, false)} ${park.d} m to the ${park.side}: green views or play space within walking distance.` });
    if (!ps.length) notes.push({ topic: "data", text: `No mosques, schools or shops are mapped within ${PLACE_R} m. OpenStreetMap is thin here, so note them on the site visit.` });
  }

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
  const ml = a.buildings.filter((b) => b.source === "ml").length;
  if (ml) notes.push({ topic: "data", text: `${ml === a.buildings.length ? "All" : `${ml} of the`} ${ml === a.buildings.length ? `${ml} ` : ""}neighbouring outlines are traced from satellite images (Microsoft's open building footprints) and given an estimated height of one or two storeys. Check heights on site.` });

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
