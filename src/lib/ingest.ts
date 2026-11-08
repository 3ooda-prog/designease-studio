import { variantKey, type Variant } from "@/lib/variants";
import { colourFamily, tidyProduct } from "@/lib/productTidy";
import { inferLayout, layoutLabel, normaliseLayout, renderLayout, type Layout } from "@/lib/layout";
export { colourFamily };

// Maps rows of the DesignEase bulk-upload CSV (see the catalogue-ingest skill) onto products.
// Nothing is guessed: blank cells stay blank, and anything doubtful becomes an issue for the reviewer.

export const TEMPLATE_COLUMNS = [
  "Serial ID", "Product Name", "Description", "Material Type", "Finish", "Tier", "Thickness (mm)", "Slip Rating", "Edge Rating",
  "Price per Unit", "Availability", "Stock Quantity (SQM)", "Lead Time (Weeks)", "MOQ (SQM)", "Origin", "Brand", "Country of Origin",
  "Price Unit", "Packaging", "Color Variant Details", "Image Uploads", "Certifications", "Sustainability Tags", "Size Options", "Supplier",
] as const;

export type PriceStatus = "confirmed" | "estimated" | "tbc";
export type Category = "tile" | "stone" | "timber" | "paint" | "cladding" | "sanitary" | "other";

export type MatrixRow = { category: Category; material_type: string; origin_country: string; tier: string | null; typical_bhd: number | null; active: boolean };

export type Mapped = {
  serial_id: string; name: string; description: string | null; material_type: string | null; finish: string[]; tier: string | null;
  thickness_mm: number[]; slip_rating: string | null; edge_rating: string | null; price: number | null; price_unit: string;
  price_status: PriceStatus; price_source: "catalogue" | "matrix" | null; availability: string | null; stock_sqm: number | null;
  lead_time_weeks: number | null; moq_sqm: number | null; origin: string | null; brand: string | null; country_of_origin: string | null;
  packaging: string | null; color_variants: { name: string; hex: string | null }[]; images: string[]; certifications: string[];
  sustainability_tags: string[]; size_options: string[]; supplier_name: string | null; category: Category; colour_family: string | null;
  uses: string[]; anti_slip: boolean; render: Record<string, unknown>;
  variants: Variant[];   // file names until published, then public URLs
  layout: Layout;        // what one sellable item is and how it is laid
  cover_checked?: boolean; // Claude confirmed the covers at upload
};

const blank = (v: unknown) => (v == null || String(v).trim() === "" ? null : String(v).trim());
const list = (v: unknown) => (blank(v) ? String(v).split(";").map((s) => s.trim()).filter(Boolean) : []);
const num = (v: unknown) => { const s = blank(v); if (!s) return null; const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) ? n : NaN; };

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

function categoryOf(material: string, name: string): Category {
  const t = `${material} ${name}`.toLowerCase();
  if (/paint|emulsion|lacquer/.test(t)) return "paint";
  if (/timber|oak|walnut|veneer|slat/.test(t) && !/porcelain|ceramic/.test(t)) return "timber";
  if (/natural|marble|granite|travertine|limestone|onyx|quartzite|slate/.test(material.toLowerCase())) return "stone";
  if (/basin|wc|toilet|tap|mixer|shower|sanitary/.test(t)) return "sanitary";
  if (/clad|panel|fluted/.test(t)) return "cladding";
  return "tile";
}

// The 2D plan and 3D views draw a tile from a few numbers; these come from the row, never invented.
function renderOf(m: { material: string; name: string; sizes: string[]; colours: { hex: string | null }[]; layout: Layout }) {
  const t = `${m.material} ${m.name}`.toLowerCase();
  const kind = /zellige/.test(t) ? "zellige" : /terrazzo/.test(t) ? "terrazzo" : /wood|oak|walnut|timber/.test(t) ? "wood"
    : /marble|travertine|onyx|calacatta|statuario|carrara|vein/.test(t) ? "marble" : /subway|gloss/.test(t) ? "gloss" : "plain";
  const r: Record<string, unknown> = { kind };
  const hexes = m.colours.map((c) => c.hex).filter(Boolean) as string[];
  if (hexes[0]) r.base = hexes[0];
  if (kind === "marble" && hexes[1]) { const [a, b, c] = rgb(hexes[1]); r.vein = 2; r.veinCol = `${a},${b},${c}`; }
  Object.assign(r, renderLayout(m.layout));
  const sz = r.tw ? null : m.sizes[0]?.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  if (sz) {
    const w = Number(sz[1]), h = Number(sz[2]);
    const div = Math.max(w, h) > 400 ? 1000 : 100; // 600x600 is millimetres, 120x280 is centimetres
    r.tw = +(w / div).toFixed(3); r.th = +(h / div).toFixed(3);
  }
  return r;
}

export function mapRow(raw: Record<string, string>, zipNames: Set<string> | null, matrix: MatrixRow[]): { mapped: Mapped; issues: string[] } {
  const issues: string[] = [];
  const name = blank(raw["Product Name"]) ?? "";
  const serial = blank(raw["Serial ID"]) ?? "";
  if (!serial) issues.push("No Serial ID");
  if (!name) issues.push("No product name");
  const material = blank(raw["Material Type"]) ?? "";
  const colours = list(raw["Color Variant Details"]).map((s) => {
    const m = s.match(/^(.*?)\s*\((#[0-9a-f]{6})\)\s*$/i);
    return m ? { name: m[1].trim(), hex: m[2].toUpperCase() } : { name: s, hex: null };
  });
  const sizes = list(raw["Size Options"]).map((s) => s.replace(/×/g, "x"));
  const images = list(raw["Image Uploads"]);
  // colours: the PDF reader's Variants column when present, else one variant per listed colour
  let variants: Variant[] = [];
  if (blank(raw["Variants"])) {
    try {
      const v = JSON.parse(raw["Variants"]) as { variants: Variant[]; rooms: string[] };
      variants = v.variants.map((x) => ({ ...x, key: x.key || variantKey(x.colour, x.style), codes: x.codes ?? [], rooms: x.rooms ?? [] }));
    } catch { issues.push("The Variants column isn't valid; colours were read from Color Variant Details instead"); }
  }
  if (!variants.length) variants = colours.filter((c) => !/^(base|vein)$/i.test(c.name)).map((c) => ({ key: variantKey(c.name, "Plain"), colour: c.name, style: "Plain", hex: c.hex, hex_source: c.hex ? "catalogue" : null, codes: [], face: null, sample: null, sample_tiles: null, rooms: [] }));
  const named = [...images, ...variants.flatMap((v) => [v.face, v.sample, ...v.rooms])].filter((f): f is string => !!f);
  if (zipNames) [...new Set(named)].filter((f) => !zipNames.has(f)).forEach((f) => issues.push(`Image missing from zip: ${f}`));
  if (!named.length) issues.push("No images");
  const noPhoto = variants.filter((v) => !v.face && !v.sample).length;
  if (variants.length && noPhoto) issues.push(`${noPhoto} of ${variants.length} colours have no photo of their own (shown recoloured, marked approximate)`);

  const thickness = list(raw["Thickness (mm)"]).map(Number);
  if (thickness.some((n) => !Number.isFinite(n))) issues.push("Thickness is not a number");

  const category = categoryOf(material, name);
  let price = num(raw["Price per Unit"]);
  if (Number.isNaN(price)) { issues.push("Price is not a number"); price = null; }
  let price_status: PriceStatus = price != null ? "estimated" : "tbc";
  let price_source: Mapped["price_source"] = price != null ? "catalogue" : null;
  const origin = blank(raw["Country of Origin"]) ?? blank(raw["Origin"]);
  if (price == null && origin) {
    // Origin matrix: only applies once an admin switches a row on.
    const hit = matrix.find((r) => r.active && r.category === category && r.material_type.toLowerCase() === material.toLowerCase()
      && r.origin_country.toLowerCase() === origin.toLowerCase() && (!r.tier || r.tier === blank(raw["Tier"])));
    if (hit?.typical_bhd != null) { price = hit.typical_bhd; price_status = "estimated"; price_source = "matrix"; }
  }

  const n = (k: string) => { const v = num(raw[k]); if (Number.isNaN(v)) { issues.push(`${k} is not a number`); return null; } return v; };
  const priceUnit0 = blank(raw["Price Unit"]);
  const guessed = inferLayout({ name, description: blank(raw["Description"]), material, sizes, priceUnit: priceUnit0 });
  let layout = guessed.layout;
  if (blank(raw["Layout"])) {
    try { layout = normaliseLayout(JSON.parse(raw["Layout"]), guessed.layout); }
    catch { issues.push("The Layout column isn't valid; the layout was read from the name and sizes instead"); }
  } else if (!guessed.sure || layout.unit !== "tile" || (layout.shape !== "square" && layout.shape !== "rectangle") || layout.handed) {
    issues.push(`Layout read from the name: ${layoutLabel(layout)}. Check it`);
    guessed.notes.forEach((n) => issues.push(`Layout: ${n}`));
  }
  const render = renderOf({ material, name, sizes, colours, layout });
  if (category !== "paint" && !render.base) issues.push("No colour hex, so the 3D view will use a neutral swatch");
  const priceUnit = priceUnit0 ?? (category === "paint" ? "L" : layout.unit === "trim" ? "piece" : "sqm");
  if (layout.unit === "sheet" && priceUnit === "sqm") issues.push("Mosaic sheet priced per sqm: check it isn't sold per sheet");
  if (layout.unit === "trim" && priceUnit === "sqm") issues.push("Trim priced per sqm: trims are usually sold per piece or linear metre");

  const mapped: Mapped = {
      serial_id: serial, name, description: blank(raw["Description"]), material_type: material || null, finish: list(raw["Finish"]),
      tier: blank(raw["Tier"]), thickness_mm: thickness.filter(Number.isFinite), slip_rating: blank(raw["Slip Rating"]),
      edge_rating: blank(raw["Edge Rating"]), price, price_unit: priceUnit, price_status, price_source,
      availability: blank(raw["Availability"]), stock_sqm: n("Stock Quantity (SQM)"), lead_time_weeks: n("Lead Time (Weeks)"),
      moq_sqm: n("MOQ (SQM)"), origin: blank(raw["Origin"]), brand: blank(raw["Brand"]), country_of_origin: blank(raw["Country of Origin"]),
      packaging: blank(raw["Packaging"]), color_variants: colours, images, certifications: list(raw["Certifications"]),
      sustainability_tags: list(raw["Sustainability Tags"]), size_options: sizes, supplier_name: blank(raw["Supplier"]), category,
      colour_family: colourFamily((render.base as string) ?? null), uses: category === "paint" ? ["paint"] : category === "cladding" ? ["clad", "wall"] : ["floor", "wall"],
      anti_slip: /R1[1-3]/i.test(blank(raw["Slip Rating"]) ?? ""), render, variants, layout,
  };
  // the colour family from hue and the colour's name, a colour named after a finish renamed, a blank finish taken
  // from the name; trims drawn as diagrams get their tile's surface in tidyMapped, once every row is read
  const t = tidyProduct(mapped, []);
  if (t.variants) mapped.variants = t.variants;
  if (t.finish) mapped.finish = t.finish;
  if (t.anti_slip) mapped.anti_slip = true;
  if (t.render) mapped.render = t.render;
  if ("colour_family" in t) mapped.colour_family = t.colour_family ?? null;
  return { issues, mapped };
}

/** Rows of one upload, after mapRow: a piece whose only picture is a technical drawing (a step, a bullnose, a
 *  trim) takes the surface photo and colour of the matching tile of the same series and colour. */
export function tidyMapped(rows: Mapped[]) {
  const notes = new Map<string, string[]>();
  for (const m of rows) {
    const t = tidyProduct(m, rows);
    if (t.variants) m.variants = t.variants;
    if (t.render) m.render = t.render;
    if ("colour_family" in t) m.colour_family = t.colour_family ?? null;
    if (t.notes.length) notes.set(m.serial_id, t.notes);
  }
  return notes;
}

export function checkColumns(fields: string[]) {
  const missing = TEMPLATE_COLUMNS.filter((c) => !fields.includes(c));
  const extra = fields.filter((f) => !(TEMPLATE_COLUMNS as readonly string[]).includes(f));
  return { missing, extra };
}
