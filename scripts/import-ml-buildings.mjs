// One-off import of open building footprints for Bahrain into the shared map (map_buildings, source 'ml'), so areas
// OpenStreetMap hasn't mapped (Janabiyah and many villages) still show their neighbouring houses.
//
// Data: Microsoft Global ML Building Footprints, licensed ODbL (https://github.com/microsoft/GlobalMLBuildingFootprints).
// The files carry no heights for Bahrain, so heights are estimated (two storeys; one for small outbuildings) and
// flagged as such. Footprints overlapping an OpenStreetMap or studio building are skipped by the database function.
//
// Run:  node scripts/import-ml-buildings.mjs [--country=Bahrain] [--bbox=minLat,minLng,maxLat,maxLng] [--dry]
// Needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (read from .env.local), and either
// SUPABASE_SERVICE_ROLE_KEY or ML_IMPORT_TOKEN: a short-lived token added to private.import_tokens beforehand, e.g.
//   insert into private.import_tokens values ('<random>', now() + interval '2 hours');
// and removed afterwards. Safe to run again: footprints are keyed on their position, and ones already in the map are skipped.

import { readFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";

const LINKS = "https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv";
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const country = arg("country") ?? "Bahrain";
const bbox = arg("bbox")?.split(",").map(Number);
const dry = process.argv.includes("--dry");

const env = { ...Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()])), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL, service = env.SUPABASE_SERVICE_ROLE_KEY, token = env.ML_IMPORT_TOKEN ?? "";
const key = service ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key || (!service && !token && !dry)) { console.error("Set SUPABASE_SERVICE_ROLE_KEY or ML_IMPORT_TOKEN (see the top of this file)."); process.exit(1); }

// area in square metres of a ring of [lng, lat]
function areaM2(ring) {
  const k = Math.cos((ring[0][1] * Math.PI) / 180) * 111320;
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] * k) * (ring[i][1] * 110540) - (ring[i][0] * k) * (ring[j][1] * 110540);
  return Math.abs(s / 2);
}

function toRow(f) {
  if (f.geometry?.type !== "Polygon") return null;
  const ring = f.geometry.coordinates[0];
  if (!ring || ring.length < 4) return null;
  const pts = ring.slice(0, -1).map(([lng, lat]) => [Math.round(lat * 1e7) / 1e7, Math.round(lng * 1e7) / 1e7]);
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const box = { min_lat: Math.min(...lats), max_lat: Math.max(...lats), min_lng: Math.min(...lngs), max_lng: Math.max(...lngs) };
  if (bbox && (box.max_lat < bbox[0] || box.min_lat > bbox[2] || box.max_lng < bbox[1] || box.min_lng > bbox[3])) return null;
  const a = areaM2(ring);
  if (a < 8) return null;   // specks, not buildings
  const h = Number(f.properties?.height);
  const cLat = (box.min_lat + box.max_lat) / 2, cLng = (box.min_lng + box.max_lng) / 2;
  const ext_id = "ml:" + createHash("sha1").update(`${cLat.toFixed(6)},${cLng.toFixed(6)},${Math.round(a)}`).digest("hex").slice(0, 16);
  return { ext_id, height: h > 0 ? h : a < 40 ? 3.3 : 6.6, outline: pts, ...box };
}

async function send(rows) {
  if (dry) return rows.length;
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${url}/rest/v1/rpc/import_ml_buildings`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ token, rows }) });
    if (r.ok) return Number(await r.json());
    const msg = await r.text();
    if (attempt >= 4 || r.status < 500) throw new Error(`Import failed (${r.status}): ${msg}`);
    await new Promise((res) => setTimeout(res, 2000 * attempt));
  }
}

const links = (await (await fetch(LINKS)).text()).split("\n").map((l) => l.split(",")).filter((c) => c[0] === country);
if (!links.length) { console.error(`No footprint files for ${country}.`); process.exit(1); }
let seen = 0, kept = 0, stored = 0;
for (const [, quadkey, fileUrl, size] of links) {
  console.log(`${country} ${quadkey} (${size})…`);
  const res = await fetch(fileUrl);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${fileUrl}`);
  const lines = createInterface({ input: Readable.fromWeb(res.body).pipe(createGunzip()), crlfDelay: Infinity });
  let batch = [];
  const inflight = new Set();
  const flush = async () => {
    const rows = batch; batch = [];
    const p = send(rows).then((n) => { stored += n; inflight.delete(p); });
    inflight.add(p);
    if (inflight.size >= 2) await Promise.race(inflight);
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    seen++;
    const row = toRow(JSON.parse(line));
    if (!row) continue;
    kept++; batch.push(row);
    if (batch.length >= 250) await flush();
    if (seen % 20000 === 0) console.log(`  ${seen} read, ${kept} kept, ${stored} stored`);
  }
  if (batch.length) await flush();
  await Promise.all(inflight);
}
console.log(`Done: ${seen} footprints read, ${kept} in range, ${stored} stored${dry ? " (dry run)" : ""}.`);
