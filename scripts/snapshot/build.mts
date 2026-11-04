// Builds exports/DesignEase-snapshot-<date>.html: one self-contained page with today's main features and a frozen
// copy of real data (published products, Inkhause's plan, the area around Inkhause and Al Janabiyah).
// Run: npx tsx scripts/snapshot/build.mts   (needs network for the public map and the catalogue)
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { build } from "esbuild";
import { join } from "path";
import { analyseArea, readArea } from "../../src/lib/areaContext";
import { PRODUCT_FIELDS } from "../../src/lib/products";
import { buildProjectData } from "../../src/lib/project";

const root = join(import.meta.dirname, "..", "..");
const env = Object.fromEntries(readFileSync(join(root, ".env.production"), "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// published products are public, so the catalogue reads without signing in
// the finishes plan also needs paints and a few more fields than the marketplace shows
const FIELDS = `${PRODUCT_FIELDS}, colour_family, uses, anti_slip`;
const all = await (await fetch(`${URL_}/rest/v1/products?select=${encodeURIComponent(FIELDS)}&is_published=eq.true&order=name`, { headers: { apikey: KEY, authorization: `Bearer ${KEY}` } })).json();
if (!Array.isArray(all)) throw new Error(`Products: ${JSON.stringify(all).slice(0, 200)}`);
const products = all.filter((p: { category: string }) => p.category !== "paint");

// the area reader keeps its map in the database; here an in-memory stand-in holds what it reads from the public map
type Row = Record<string, unknown>;
function memoryDb() {
  const tables: Record<string, Row[]> = {};
  let n = 0;
  return {
    from(t: string) {
      const rows = (tables[t] ??= []);
      const filters: ((r: Row) => boolean)[] = [];
      const q = {
        select: () => q, limit: () => q,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
        in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
        gte: (k: string, v: number) => (filters.push((r) => (r[k] as number) >= v), q),
        lte: (k: string, v: number) => (filters.push((r) => (r[k] as number) <= v), q),
        upsert: (list: Row[], o?: { onConflict?: string }) => {
          const keys = (o?.onConflict ?? "id").split(",");
          for (const r of list) {
            const i = rows.findIndex((x) => keys.every((k) => x[k] === r[k]));
            if (i >= 0) rows[i] = { ...rows[i], ...r }; else rows.push({ id: `m${++n}`, ...r });
          }
          return Promise.resolve({ error: null });
        },
        then: (ok: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows.filter((r) => filters.every((f) => f(r))), error: null }).then(ok),
      };
      return q;
    },
  };
}
async function area(lat: number, lng: number, scope: string) {
  const a = await readArea(memoryDb() as never, { lat, lng }, scope === "interior" ? 140 : 180);
  const ctx = { ...a, unit: null };
  return { ...ctx, notes: analyseArea(ctx, scope) };
}
console.log(`${products.length} products; reading the public map…`);
// the public map servers are sometimes busy: the last good reading is kept and used when they are
const cache = join(root, ".next", "snapshot-areas.json");
let inkArea, janArea;
try {
  [inkArea, janArea] = [await area(26.2157062, 50.5891154, "interior"), await area(26.188718, 50.474801, "build")];
  mkdirSync(join(root, ".next"), { recursive: true });
  writeFileSync(cache, JSON.stringify({ inkArea, janArea }));
} catch (e) {
  console.log(`Map servers busy (${(e as Error).message}); using the last reading.`);
  ({ inkArea, janArea } = JSON.parse(readFileSync(cache, "utf8")));
}

// Al Janabiyah villa, as its project page builds it (the drawing sheets stay out: they're private and need the server)
const jan = JSON.parse(readFileSync(join(import.meta.dirname, "janabiyah.json"), "utf8"));
const villa = await buildProjectData({ user: null, project: jan.project, cfg: jan.cfg, docs: jan.docs, products: [...all, ...jan.spec], sels: jan.sels, miles: jan.miles, profile: null } as never);
(villa.engine as { sheets: unknown[] }).sheets = [];

const snap = {
  date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  products,
  phases: ["Land and brief", "Vision", "Concept", "Design development", "Permits", "Tender", "Build", "Handover", "Aftercare"].map((n) => ({ n, d: "" })),
  inkhause: { name: "Inkhause", ...JSON.parse(readFileSync(join(import.meta.dirname, "inkhause.json"), "utf8")), area: inkArea },
  janabiyah: { name: "Al Janabiyah villa", client: "Ahmed", phase: jan.project.phase, area: janArea, engine: villa.engine, markup: villa.markup },
};

// one script and one stylesheet, inlined
const out = join(root, ".next", "snapshot");
await build({ entryPoints: [join(import.meta.dirname, "entry.tsx")], bundle: true, minify: true, format: "iife", outdir: out, jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' }, loader: { ".svg": "dataurl" }, tsconfig: join(root, "tsconfig.json"), logLevel: "warning" });
const js = readFileSync(join(out, "entry.js"), "utf8"), css = readFileSync(join(out, "entry.css"), "utf8");
const safe = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>DesignEase Studio, snapshot of ${snap.date}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Vollkorn:ital,wght@0,400;0,500;0,600;1,400&family=Work+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<script>try{var t=localStorage.getItem('de-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}</script>
<style>:root{--display:'Vollkorn',Georgia,serif;--body:'Work Sans',system-ui,-apple-system,'Segoe UI',sans-serif}</style>
<style>${css}</style>
</head><body><div id="root"></div>
<script>window.__SNAP=${safe(JSON.stringify(snap))};</script>
<script>${safe(js)}</script>
</body></html>`;
mkdirSync(join(root, "exports"), { recursive: true });
const file = join(root, "exports", `DesignEase-snapshot-${new Date().toISOString().slice(0, 10)}.html`);
writeFileSync(file, html);
console.log(`Wrote ${file} (${(html.length / 1048576).toFixed(1)} MB)`);
