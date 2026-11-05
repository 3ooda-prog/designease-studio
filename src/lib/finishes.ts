import type { SupabaseClient } from "@supabase/supabase-js";

// Finishes in a design pack (concept boards, material call-outs, elevations) become the project's finishes plan by
// themselves, so the client opens a plan that already says what the designer specified. Claude reads each finish and
// says which plan rooms it belongs to; this file checks that against the plan, finds the product (the marketplace
// when it carries the same product, else a project-only product with the document's spec and price to confirm) and
// saves the selection. A choice a person made after the document arrived is never replaced.

export const FINISH_SURFACES = ["floor", "wall", "paint", "feature", "worktop", "joinery", "other"] as const;

// documents that can carry room finishes (a later part of a document is always checked)
export const FINISH_DOCS = new Set(["brief", "concept", "arch", "cad", "orders", "other"]);

export const FINISHES_SYSTEM = `You read the finishes a home or interior designer in Bahrain specified for each room of a project, from pages of a design pack, concept board, drawing set or finish schedule. Report only what the pages show; never guess products. Return an empty list when the pages carry no finishes.
- finishes: every finish and material the document specifies for a room (concept boards, material call-outs, elevations, finish schedules): floor tiles, wall tiles, paint colours, wallpaper, feature walls and cladding, worktops, cabinet and joinery finishes. Read every page and every swatch label: each labelled material swatch on a board (tile, porcelain, stone, wallpaper, cladding, paint) is a finish, even when the same board shows furniture; wallpaper is a feature wall, and wallpaper above panelling or wainscot on the same wall is two entries (the wallpaper first, as it is the named product). A kitchen, island or cladding elevation counts even when it names no product. Give each finish its own entry; when a room has two finishes on one surface (a shower wall in a different tile), list both, the main one first. In a bath or WC, give its floor too: when the render shows the floor in one of the named tiles, that tile is the floor. When an open-plan space shares a named floor across its rooms, give that named product for each of those rooms rather than a separate unnamed floor entry. Not furniture, lighting, sanitaryware, rugs or decor; but wallpaper, tiles, stone, porcelain and paint are always finishes, never decor, even on a board full of furniture. Before answering, check every product label printed with a supplier code (such as "#EA2026/AWB1") appears in your list unless it is furniture.
  room: the room as the document names it ("Ahmed's bathroom"). zones: the plan room ids it belongs to, from the plan rooms listed below; match by name, type, storey and layout (an en-suite drawn beside a bedroom is that bedroom's bath; a "living room" page drawing a kitchen, dining and living space covers each of those rooms). Empty when no plan room fits.
  surface: floor; wall (wall tiles: only in baths, WCs, kitchens and laundries, a kitchen's backsplash); paint (wall paint); feature (a feature-wall finish in a dry room: wallpaper, cladding, panelling or stone; list each one, even several in one room); worktop; joinery (cabinet or panel finishes); other.
  item: the product or material as named ("Travertine Tile"), supplier as named ("East Ceramica"), code as printed (e.g. "#EA2026/OP5"), size in cm as printed ("60x120"), colour in words, hex: the colour of its swatch or of the surface in the render as #RRGGBB, material (porcelain, ceramic, marble, travertine, stone, timber, wallpaper, paint...), finish (Polished, Glossy, Honed, Matte, Textured), page number. marketplace: the marketplace id below only when it is the same product (same supplier and range, or same item when no supplier is named); otherwise empty. note: what else the page says about it, or "colour estimated from the render" when no product is named.`;

const str = { type: "string" } as const;
const FINISH_LIST = {
  type: "array",
  items: {
    type: "object", additionalProperties: false,
    required: ["room", "zones", "surface", "item", "supplier", "code", "size", "colour", "hex", "material", "finish", "page", "marketplace", "note"],
    properties: {
      room: str, zones: { type: "array", items: str }, surface: { type: "string", enum: FINISH_SURFACES }, item: str, supplier: str, code: str, size: str,
      colour: str, hex: str, material: str, finish: str, page: { type: "number" }, marketplace: str, note: str,
    },
  },
} as const;
export const FINISHES_SCHEMA = { type: "object", additionalProperties: false, required: ["finishes"], properties: { finishes: FINISH_LIST } } as const;
export type Finish = { room: string; zones: string[]; surface: (typeof FINISH_SURFACES)[number]; item: string; supplier: string; code: string; size: string; colour: string; hex: string; material: string; finish: string; page: number; marketplace: string; note: string };

type PlanRoom = { id: string; name: string; type: string; group?: string; r: number[] };
type Plan = Record<string, { name?: string; rooms: PlanRoom[] }>;
type Market = { id: string; serial_id: string; name: string; brand: string | null; material_type: string | null; colour_family: string | null; size_options: string[]; uses: string[]; category: string; variants: { key: string; colour: string }[] | null };

// what Claude is told about the project: its plan rooms and the marketplace products a finish could be
// named finishes from earlier parts of the same document, so a later page that shows them unlabelled can name them
export const earlierNote = (prior: Finish[] = []) => {
  const lines = prior.filter((f) => named(f)).map((f) => `${f.room}, ${f.surface}: ${[f.item, f.supplier, f.code].filter(Boolean).join(", ")}`);
  return lines.length ? `\n\nNamed on earlier pages of this document (use these names when a page shows the same material unlabelled):\n${[...new Set(lines)].join("\n")}` : "";
};

// The marketplace products Claude is shown while reading a document: this project's own and chosen products and
// a varied starter set, never the whole marketplace (thousands of lines). Finishes it can't match are looked up
// afterwards by code or exact name (see findInMarket).
export async function marketShortlist(supabase: SupabaseClient, projectId: string): Promise<Market[]> {
  const F = "id, serial_id, name, brand, material_type, colour_family, size_options, uses, category, variants";
  const [{ data: sels }, { data: own }, { data: starter }] = await Promise.all([
    supabase.from("selections").select("value, surface").eq("project_id", projectId),
    supabase.from("products").select(F).eq("project_id", projectId),
    supabase.rpc("starter_products", { lim: 150 }).select(F),
  ]);
  const chosen = [...new Set((sels ?? []).filter((s: { value: string | null; surface: string }) => s.surface !== "paint" && s.value && !s.value.startsWith("#")).map((s: { value: string }) => s.value.split("~")[0]))];
  const { data: picked } = chosen.length ? await supabase.from("products").select(F).in("serial_id", chosen) : { data: [] };
  return [...new Map([...((own ?? []) as Market[]), ...((picked ?? []) as Market[]), ...((starter ?? []) as unknown as Market[])].map((p) => [p.id, p])).values()];
}

// A finish Claude couldn't match to the shortlist: the marketplace is searched for its printed code, then for its
// exact name. Only a single, unambiguous hit counts; anything else stays a project-only product to specify.
async function findInMarket(supabase: SupabaseClient, f: Finish, use: string | undefined) {
  const one = async (q: string, exact?: (name: string) => boolean) => {
    if (q.trim().length < 3) return null;
    const { data } = await supabase.rpc("search_products", { q, use_: use ?? null, lim: 5 }).select("id, serial_id, name, variants, uses");
    const hits = ((data ?? []) as { id: string; serial_id: string; name: string; variants: { key: string; colour: string }[] | null; uses: string[] }[]).filter((p) => !exact || exact(p.name));
    return hits.length === 1 ? hits[0] : null;
  };
  const code = f.code.replace(/^#/, "").trim();
  const hit = (code ? await one(code) : null) ?? (f.item ? await one(f.item, (n) => n.trim().toLowerCase() === f.item.trim().toLowerCase()) : null);
  if (!hit) return null;
  // the colour, when the product has several and the document names one
  const v = (hit.variants ?? []).find((x) => f.colour && x.colour.toLowerCase() === f.colour.trim().toLowerCase());
  return { id: hit.id, value: v ? `${hit.serial_id}~${v.key}` : hit.serial_id, uses: hit.uses ?? [] };
}

export function finishesContext(plan: Plan, market: Market[]) {
  const rooms = Object.entries(plan).flatMap(([f, fl]) => (fl.rooms ?? []).map((r) => `${f}-${r.id}|${r.name}|${r.type}|${fl.name ?? f}|${r.group ?? ""}|${r.r.join(",")}`));
  const prods = market.filter((p) => p.category !== "paint").flatMap((p) => {
    const line = (id: string, name: string) => `${id}|${name}|${p.brand ?? ""}|${p.material_type ?? ""}|${p.colour_family ?? ""}|${p.size_options?.[0] ?? ""}|${p.uses.join(",")}`;
    const vs = p.variants ?? [];
    return vs.length ? vs.map((v) => line(`${p.serial_id}~${v.key}`, `${p.name} ${v.colour}`)) : [line(p.serial_id, p.name)];
  });
  if (!rooms.length) return "";
  return `Plan rooms (zone id|name|type|storey|suite|x0,x1,y0,y1 in metres):\n${rooms.join("\n")}\n\nMarketplace products (id|name|supplier|material|colour|size|uses):\n${prods.join("\n")}`;
}

// later pages add finishes; the same item for the same rooms and surface is kept once
export function mergeFinishes(a: Finish[] = [], b: Finish[] = []) {
  const k = (x: Finish) => `${x.zones.slice().sort().join(",") || x.room.toLowerCase()}|${x.surface}|${(x.code || x.item).toLowerCase()}`;
  const out = [...a];
  for (const f of b) if (!out.some((x) => k(x) === k(f))) out.push(f);
  return out;
}
// a finish that names a product (code, supplier or marketplace item) wins a surface over one read from a render
const named = (f: Finish) => (f.marketplace ? 2 : 0) + (f.code ? 2 : 0) + (f.supplier && !/^custom/i.test(f.supplier) ? 1 : 0);

// the engine's rules for which surfaces a room has (src/engine/project.js, surfsOf)
const OUTDOOR = new Set(["terrace", "balcony"]);
const HAS_WALL = new Set(["bath", "wc", "kitchen", "kitchen2", "laundry"]);
const surfacesOf = (type: string) => ["floor", ...(HAS_WALL.has(type) ? ["wall"] : []), ...(!OUTDOOR.has(type) && type !== "bath" && type !== "wc" ? ["paint", "feat"] : [])];
const PLAN_SURFACE: Record<string, string> = { floor: "floor", wall: "wall", paint: "paint", feature: "feat" };
const USE_OF: Record<string, string> = { floor: "floor", wall: "wall", feat: "clad" };

const hexOk = (h: string) => /^#?[0-9a-f]{6}$/i.test(h ?? "") ? `#${h.replace("#", "").toUpperCase()}` : null;
function sizeM(size: string): [number, number] {
  const m = (size ?? "").match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i);
  if (!m) return [0.6, 0.6];
  const k = Math.max(+m[1], +m[2]) > 400 ? 1000 : 100; // printed in mm or cm
  return [+m[1] / k, +m[2] / k];
}
function familyOf(hex: string | null, colour: string) {
  const w = colour.toLowerCase();
  const named = ["white", "beige", "grey", "black", "brown", "green", "blue"].find((c) => w.includes(c) || (c === "grey" && w.includes("gray")));
  if (named) return named[0].toUpperCase() + named.slice(1);
  if (!hex) return null;
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 60) return "Black";
  if (mx - mn < 18) return mx > 215 ? "White" : "Grey";
  if (b > r && b > g) return "Blue";
  if (g > r && g >= b) return "Green";
  return mx > 170 ? "Beige" : "Brown";
}
// the engine draws veins as "r,g,b": a darker shade of the base colour
const veinOf = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * 0.72)).join(","); };
const FINISHES = ["Polished", "Glossy", "Honed", "Matte", "Textured"];

// a project-only product for a finish the marketplace doesn't carry: the document's spec, unpublished, price to confirm
function specProduct(f: Finish, surface: string, projectId: string, docId: string, docTitle: string) {
  const hex = hexOk(f.hex);
  const m = `${f.material} ${f.item}`.toLowerCase();
  const kind = /wallpaper/.test(m) ? "plain" : /wood|timber|oak|walnut|veneer/.test(m) ? (surface === "feat" ? "slat" : "wood") : /travertine|marble|stone|onyx/.test(m) ? "marble" : /gloss/.test(`${m} ${f.finish}`.toLowerCase()) ? "gloss" : "plain";
  const category = /wallpaper/.test(m) ? "cladding" : /timber|wood panel|veneer/.test(m) && surface === "feat" ? "timber" : /marble|travertine|stone|onyx/.test(m) && !/porcelain|ceramic/.test(m) ? "stone" : "tile";
  const [tw, th] = sizeM(f.size);
  const fin = FINISHES.find((x) => x.toLowerCase() === (f.finish ?? "").toLowerCase().replace(/^matt$/, "matte")) ?? (kind === "gloss" ? "Glossy" : "Matte");
  const code = (f.code ?? "").replace(/^#/, "").trim();
  const slug = (code || `${f.supplier} ${f.item}`).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "ITEM";
  return {
    serial_id: `SPEC-${projectId.slice(0, 6).toUpperCase()}-${slug}`,
    project_id: projectId, source_doc: docId, is_published: false, price_status: "tbc", supplier_code: code || null,
    category, name: `${f.item || `${f.material} ${surface}`.trim()}${f.supplier || code ? "" : " (to specify)"}`, brand: f.supplier || null, material_type: f.material ? f.material[0].toUpperCase() + f.material.slice(1) : null,
    colour_family: familyOf(hex, f.colour ?? ""), finish: [fin], size_options: f.size ? [f.size] : [], uses: [USE_OF[surface]],
    description: [`Specified in ${docTitle}${f.page ? `, page ${f.page}` : ""} for ${f.room}.`, code && `Supplier code ${f.code}.`, f.colour && `Colour: ${f.colour}.`, f.note].filter(Boolean).join(" "),
    render: { kind, base: hex ?? "#BDB8B0", tw, th, ...(kind === "marble" ? { vein: 1, veinCol: veinOf(hex ?? "#BDB8B0") } : {}) },
  };
}

export type Applied = { zone: string; surface: string; value: string; product: string; spec: boolean };
export type ApplyResult = { applied: Applied[]; kept: string[]; notOnPlan: Finish[]; specs: string[] };

// Puts a document's finishes on the finishes plan. Replaces a surface that is empty, set by a document, or chosen
// before this document arrived; keeps a person's choice made after it.
export async function applyFinishes(supabase: SupabaseClient, projectId: string, doc: { id: string; title: string; created_at: string }, finishes: Finish[], plan: Plan): Promise<ApplyResult> {
  const zones = new Map<string, PlanRoom>(Object.entries(plan).flatMap(([f, fl]) => (fl.rooms ?? []).map((r) => [`${f}-${r.id}`, r] as [string, PlanRoom])));
  const out: ApplyResult = { applied: [], kept: [], notOnPlan: [], specs: [] };
  if (!zones.size || !finishes.length) return { ...out, notOnPlan: finishes };

  // only the products this document can touch: those Claude named, and the project's own spec products
  const named_ = [...new Set(finishes.map((f) => f.marketplace?.split("~")[0]).filter((s): s is string => !!s))];
  const [{ data: own }, { data: refd }] = await Promise.all([
    supabase.from("products").select("id, serial_id, variants, project_id, uses").eq("project_id", projectId),
    named_.length ? supabase.from("products").select("id, serial_id, variants, project_id, uses").in("serial_id", named_) : Promise.resolve({ data: [] }),
  ]);
  const market = [...(own ?? []), ...(refd ?? [])];
  const idOf = new Map<string, string>(), usesOf = new Map<string, string[]>();
  (market ?? []).forEach((p: { id: string; serial_id: string; variants: { key: string }[] | null; uses: string[] }) => {
    idOf.set(p.serial_id, p.id); usesOf.set(p.serial_id, p.uses ?? []);
    (p.variants ?? []).forEach((v) => idOf.set(`${p.serial_id}~${v.key}`, p.id));
  });
  const { data: sels } = await supabase.from("selections").select("zone_id, surface, source, updated_at").eq("project_id", projectId);
  const prior = new Map((sels ?? []).map((s: { zone_id: string; surface: string; source?: string; updated_at: string }) => [`${s.zone_id}:${s.surface}`, s]));
  const arrived = new Date(doc.created_at).getTime();

  const rows: Record<string, unknown>[] = [];
  // an open-plan floor read from a render, with no product named, takes the named floor of the rooms it shares
  finishes = finishes.map((f) => {
    if (named(f) || f.zones.length < 2) return f;
    const like = finishes.find((g) => g !== f && named(g) && g.surface === f.surface && g.zones.some((z) => f.zones.includes(z)));
    return like ? { ...like, zones: f.zones, note: `${like.note ? `${like.note} ` : ""}Same floor runs through ${f.room}.`.trim() } : f;
  });
  const ordered = finishes.map((f, i) => ({ f, i })).sort((a, b) => named(b.f) - named(a.f) || a.i - b.i).map((x) => x.f);
  for (const f of ordered) {
    const surface = PLAN_SURFACE[f.surface];
    const targets = (f.zones ?? []).filter((z) => zones.has(z) && surface && surfacesOf(zones.get(z)!.type).includes(surface));
    const open = targets.filter((z) => !rows.some((r) => r.zone_id === z && r.surface === surface));
    if (!open.length) { out.notOnPlan.push(f); continue; } // none, or a second finish on a surface already set (a shower wall)
    let value: string | null = null, productId: string | null = null, spec = false, label = f.item;
    let found: Awaited<ReturnType<typeof findInMarket>> = null;
    if (surface === "paint") {
      value = hexOk(f.hex);
    } else if (f.marketplace && idOf.has(f.marketplace)) {
      value = f.marketplace; productId = idOf.get(f.marketplace)!;
    } else if (named(f) && (found = await findInMarket(supabase, f, USE_OF[surface]))) {
      value = found.value; productId = found.id;
    } else {
      const p = specProduct(f, surface, projectId, doc.id, doc.title);
      // one product can serve several surfaces (the same porcelain on a bath's floor and walls)
      p.uses = [...new Set([...(usesOf.get(p.serial_id) ?? []), ...p.uses])];
      usesOf.set(p.serial_id, p.uses);
      const { data: saved, error } = await supabase.from("products").upsert(p, { onConflict: "serial_id" }).select("id, serial_id").single();
      if (error || !saved) { out.notOnPlan.push({ ...f, note: `${f.note ? `${f.note} ` : ""}(couldn't add the product: ${error?.message})` }); continue; }
      value = saved.serial_id; productId = saved.id; spec = true; label = p.name;
      if (!out.specs.includes(saved.serial_id)) out.specs.push(saved.serial_id);
    }
    if (!value) { out.notOnPlan.push(f); continue; }
    for (const z of open) {
      const key = `${z}:${surface}`, was = prior.get(key);
      if (was && was.source !== "doc" && new Date(was.updated_at).getTime() > arrived) { out.kept.push(key); continue; }
      rows.push({ project_id: projectId, zone_id: z, surface, value, product_id: productId, paint_hex: surface === "paint" ? value : null, feat_side: null, source: "doc", source_doc: doc.id, updated_at: new Date().toISOString() });
      out.applied.push({ zone: z, surface, value, product: label, spec });
    }
  }
  if (rows.length) {
    const { error } = await supabase.from("selections").upsert(rows, { onConflict: "project_id,zone_id,surface" });
    if (error) throw new Error(`Couldn't save the finishes: ${error.message}`);
  }
  return out;
}
