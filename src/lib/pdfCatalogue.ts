"use client";
// Reads a supplier catalogue PDF in the browser: page text, where each picture sits, marked-up page images
// for Claude, and full-resolution crops once Claude has said which picture belongs to which product.
// Follows the catalogue-ingest skill (reference/designease-catalogue-ingest-skill.zip).
import * as pdfjs from "pdfjs-dist";
import { TEMPLATE_COLUMNS } from "@/lib/ingest";
import type { FoundProduct } from "@/lib/cataloguePrompt";
import { variantKey } from "@/lib/variants";
import { subSource, type Source } from "@/lib/pictureSource";
export { subSource };

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
}

export type Picture = { id: number; page: number; box: [number, number, number, number]; srcW: number; srcH: number };
export type PageInfo = { page: number; text: string; jpeg: string; pictures: Picture[] };
type Pdf = Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;

// Supplier PDFs often embed JPEG 2000 images and unembedded fonts; pdf.js needs its decoders and font data for those.
export const openPdf = async (file: File) => pdfjs.getDocument({
  data: new Uint8Array(await file.arrayBuffer()),
  wasmUrl: "/pdfjs/wasm/", iccUrl: "/pdfjs/iccs/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdfjs/standard_fonts/",
}).promise;

const MIN_PT = 60;      // ignore logos and icons smaller than this (PDF points)
const THUMB_W = 1100;   // width of the page image sent to Claude
const SCENE_W = 640;    // photo-only pages: enough to recognise a room scene

// Walk the drawing operators, keeping the current transform, and record the box of every image drawn.
async function pictureBoxes(page: Awaited<ReturnType<Pdf["getPage"]>>) {
  const ops = await page.getOperatorList();
  const { OPS, Util } = pdfjs;
  const vp = page.getViewport({ scale: 1 });
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const out: { box: [number, number, number, number]; srcW: number; srcH: number }[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm.slice());
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = Util.transform(ctm, args) as number[];
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm.slice()); if (args?.[0]) ctm = Util.transform(ctm, args[0]) as number[]; }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat) {
      const m = Util.transform(vp.transform, ctm) as number[];
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const box: [number, number, number, number] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(vp.width, Math.max(...xs)), Math.min(vp.height, Math.max(...ys))];
      const w = box[2] - box[0], h = box[3] - box[1];
      const srcW = fn === OPS.paintInlineImageXObject ? args?.[0]?.width : args?.[1], srcH = fn === OPS.paintInlineImageXObject ? args?.[0]?.height : args?.[2];
      if (w >= MIN_PT && h >= MIN_PT && !out.some((o) => Math.abs(o.box[0] - box[0]) < 2 && Math.abs(o.box[1] - box[1]) < 2 && Math.abs(o.box[2] - box[2]) < 2))
        out.push({ box, srcW: Number(srcW) || 0, srcH: Number(srcH) || 0 });
    }
  }
  return out;
}

async function render(pdf: Pdf, n: number, scale: number) {
  const page = await pdf.getPage(n);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
  await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
  return { page, canvas };
}

// Page image for Claude with every picture outlined and numbered (ids are unique across the catalogue).
export async function readPage(pdf: Pdf, n: number, nextId: () => number): Promise<PageInfo> {
  const page = await pdf.getPage(n);
  const vp1 = page.getViewport({ scale: 1 });
  const [boxes, text] = await Promise.all([pictureBoxes(page), page.getTextContent()]);
  const str = text.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " ").trim();
  // a lifestyle page (one big photo, almost no text) only needs to be recognised, so it is sent smaller
  const big = boxes.some((b) => (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) > vp1.width * vp1.height * 0.55);
  const scale = (str.length < 80 && big ? SCENE_W : THUMB_W) / vp1.width;
  const { canvas } = await render(pdf, n, scale);
  const ctx = canvas.getContext("2d")!;
  const pictures: Picture[] = boxes.map((b) => ({ id: nextId(), page: n, ...b }));
  ctx.lineWidth = 3; ctx.font = "bold 26px sans-serif"; ctx.textBaseline = "top";
  const labels: [number, number][] = [];
  pictures.forEach((p) => {
    const [x0, y0, x1, y1] = p.box.map((v) => v * scale);
    ctx.strokeStyle = "#E3262E"; ctx.strokeRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
    // overlapping pictures would stack their labels on top of each other; move later ones down
    let ly = y0 + 2;
    while (labels.some(([lx, lyy]) => Math.abs(lx - x0) < 90 && Math.abs(lyy - ly) < 34)) ly += 36;
    labels.push([x0, ly]);
    const label = `#${p.id}`, w = ctx.measureText(label).width + 12;
    ctx.fillStyle = "#E3262E"; ctx.fillRect(x0 + 2, ly, w, 32); ctx.fillStyle = "#FFFFFF"; ctx.fillText(label, x0 + 8, ly + 3);
  });
  const jpeg = canvas.toDataURL("image/jpeg", 0.72).split(",")[1];
  return { page: n, text: str, jpeg, pictures };
}

// Tile close-ups are often staged: a backlit slab above a dark reflective floor, or a frame around the face.
// Edge rows and columns much darker than the material are trimmed so only the surface itself remains.
function trimDarkEdges(c: HTMLCanvasElement) {
  const S = 160, k = Math.min(1, S / Math.max(c.width, c.height));
  const sw = Math.max(8, Math.round(c.width * k)), sh = Math.max(8, Math.round(c.height * k));
  const s = document.createElement("canvas"); s.width = sw; s.height = sh;
  s.getContext("2d")!.drawImage(c, 0, 0, sw, sh);
  const d = s.getContext("2d")!.getImageData(0, 0, sw, sh).data;
  const lum = (x: number, y: number) => { const i = (y * sw + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
  const rows = Array.from({ length: sh }, (_, y) => { let t = 0; for (let x = 0; x < sw; x++) t += lum(x, y); return t / sw; });
  const cols = Array.from({ length: sw }, (_, x) => { let t = 0; for (let y = 0; y < sh; y++) t += lum(x, y); return t / sh; });
  const median = (a: number[]) => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const cut = (a: number[]) => {
    const m = median(a), dark = (v: number) => v < m * 0.45;
    let lo = 0, hi = a.length;
    while (lo < a.length * 0.4 && dark(a[lo])) lo++;
    while (hi > a.length * 0.6 && dark(a[hi - 1])) hi--;
    return [lo, hi];
  };
  const [y0, y1] = cut(rows), [x0, x1] = cut(cols);
  if (y0 === 0 && y1 === sh && x0 === 0 && x1 === sw) return { c, x: 0, y: 0 };
  const X0 = Math.floor(x0 / k), Y0 = Math.floor(y0 / k), W = Math.max(1, Math.floor((x1 - x0) / k) - 2), H = Math.max(1, Math.floor((y1 - y0) / k) - 2);
  const o = document.createElement("canvas"); o.width = W; o.height = H;
  o.getContext("2d")!.drawImage(c, X0 + 1, Y0 + 1, W, H, 0, 0, W, H);
  return { c: o, x: X0 + 1, y: Y0 + 1 };
}


// Re-cuts a frame from the page at full resolution, as the reader first did.
export async function cutFrame(pdf: Pdf, s: Source) {
  const page = await pdf.getPage(s.page);
  const w1 = page.getViewport({ scale: 1 }).width;
  const scale = Math.min(Math.max(2, s.scale || 2), 7000 / w1, 4);
  const { canvas } = await render(pdf, s.page, scale);
  const [x0, y0, x1, y1] = s.box.map((v) => Math.round(v * scale));
  const c = document.createElement("canvas"); c.width = Math.max(8, x1 - x0); c.height = Math.max(8, y1 - y0);
  c.getContext("2d")!.drawImage(canvas, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.93));
  return { blob, w: c.width, h: c.height, colours: sampleColours(c) };
}

// The page drawn small enough to show on screen, for the reviewer's frame view.
export async function pageImage(pdf: Pdf, n: number, width: number) {
  const page = await pdf.getPage(n);
  const vp1 = page.getViewport({ scale: 1 });
  const { canvas } = await render(pdf, n, width / vp1.width);
  return { url: canvas.toDataURL("image/jpeg", 0.85), pw: vp1.width, ph: vp1.height };
}

// Crops at the picture's own resolution (never downsampled), inset a few pixels to drop borders.
// Pictures listed in faceIds are tile close-ups and get their dark staging trimmed.
export async function cropPictures(pdf: Pdf, wanted: Picture[], faceIds: Set<number>, onPage?: (done: number, total: number) => void) {
  const byPage = new Map<number, Picture[]>();
  wanted.forEach((p) => byPage.set(p.page, [...(byPage.get(p.page) ?? []), p]));
  const out = new Map<number, Crop>();
  let done = 0;
  for (const [n, pics] of byPage) {
    const page = await pdf.getPage(n);
    const vp1 = page.getViewport({ scale: 1 }), w1 = vp1.width;
    // native resolution of the sharpest picture on the page, capped to keep the canvas within browser limits
    const native = Math.max(2, ...pics.map((p) => (p.srcW ? p.srcW / (p.box[2] - p.box[0]) : 2)));
    const scale = Math.min(native, 7000 / w1, 4);
    const { canvas } = await render(pdf, n, scale);
    for (const p of pics) {
      let [x0, y0, x1, y1] = p.box.map((v) => Math.round(v * scale));
      x0 += 4; y0 += 4; x1 -= 4; y1 -= 4;
      const w = x1 - x0, h = y1 - y0;
      const raw = document.createElement("canvas"); raw.width = w; raw.height = h;
      raw.getContext("2d")!.drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
      const t = faceIds.has(p.id) ? trimDarkEdges(raw) : { c: raw, x: 0, y: 0 }, c = t.c;
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.93));
      const X = x0 + t.x, Y = y0 + t.y;
      const src: Source = { page: n, box: [X / scale, Y / scale, (X + c.width) / scale, (Y + c.height) / scale], pw: vp1.width, ph: vp1.height, scale };
      out.set(p.id, { blob, w: c.width, h: c.height, colours: sampleColours(c), src });
    }
    onPage?.(++done, byPage.size);
  }
  return out;
}

// Base colour from the mid-tones; vein from whichever extreme sits furthest from it (the skill's method).
export function sampleColours(c: HTMLCanvasElement | ImageBitmap) {
  const s = document.createElement("canvas"); s.width = s.height = 96;
  s.getContext("2d")!.drawImage(c, 0, 0, 96, 96);
  const d = s.getContext("2d")!.getImageData(0, 0, 96, 96).data;
  const px: [number, number, number, number][] = [];
  for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2], d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114]);
  px.sort((a, b) => a[3] - b[3]);
  const med = (list: typeof px) => [0, 1, 2].map((k) => list.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0);
  const pct = (q: number) => Math.floor((px.length - 1) * q);
  const base = med(px.slice(pct(0.3), pct(0.7) + 1));
  const dark = med(px.slice(0, Math.max(1, pct(0.007) + 1))), light = med(px.slice(pct(0.993)));
  const lum = (c: number[]) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  const vein = Math.abs(lum(dark) - lum(base)) >= Math.abs(lum(light) - lum(base)) ? dark : light;
  const hex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  return { base: hex(base), vein: hex(vein) };
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
const uniq = <T,>(a: T[]) => [...new Set(a.filter((x) => x !== "" && x != null))];

// Products found in different page batches come back separately; merge them by name, and variants by colour and style.
// "Luce Marble White" inside the product "Luce" is just "Marble White".
const cleanColour = (product: string, colour: string) => {
  const words = product.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (let n = words.length; n > 0; n--) {
    const re = new RegExp(`^${words.slice(0, n).join("\\s+")}\\s+`, "i");
    if (re.test(colour) && colour.replace(re, "").trim()) return colour.replace(re, "").trim();
  }
  return colour.trim();
};

export function mergeFound(into: Map<string, FoundProduct>, incoming: FoundProduct[]) {
  const list = incoming.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, colour: cleanColour(p.name, v.colour) })) }));
  for (const p of list) {
    const k = p.name.trim().toLowerCase(), have = into.get(k);
    if (!have) { into.set(k, { ...p, variants: p.variants.map((v) => ({ ...v })) }); continue; }
    have.rooms = [...new Set([...have.rooms, ...p.rooms])];
    if (!have.layout && p.layout) have.layout = p.layout;
    else if (have.layout && p.layout) { have.layout.laying_patterns = [...new Set([...have.layout.laying_patterns, ...p.layout.laying_patterns])]; have.layout.handed ||= p.layout.handed; if (!have.layout.piece_size) have.layout.piece_size = p.layout.piece_size; if (!have.layout.pieces_per_sheet) have.layout.pieces_per_sheet = p.layout.pieces_per_sheet; }
    for (const f of ["description", "material_type", "slip_rating", "edge_rating", "origin", "country_of_origin", "brand", "price", "packaging"] as const) if (!have[f] && p[f]) have[f] = p[f];
    have.sizes.push(...p.sizes.filter((s) => !have.sizes.some((h) => h.size === s.size && h.thickness_mm === s.thickness_mm && h.finish === s.finish)));
    for (const v of p.variants) {
      const hv = have.variants.find((o) => variantKey(o.colour, o.style) === variantKey(v.colour, v.style));
      if (!hv) { have.variants.push({ ...v }); continue; }
      if (hv.face < 0) hv.face = v.face;
      if (hv.sample < 0) { hv.sample = v.sample; hv.sample_tiles_across = v.sample_tiles_across; hv.sample_tiles_down = v.sample_tiles_down; }
      hv.rooms = [...new Set([...hv.rooms, ...v.rooms])]; hv.codes = [...new Set([...hv.codes, ...v.codes])];
      if (!hv.hex_hint) hv.hex_hint = v.hex_hint;
    }
  }
}

// a mosaic's sizes name the sheet and the chip on it, "31x31(5x5chips)", so the size list says what is sold
function sheetSizes(p: FoundProduct) {
  const l = p.layout;
  if (l?.unit !== "sheet" || !l.piece_size) return null;
  const split = (s: string) => s.split(/[/;,|]| or /).map((t) => t.replace(/×/g, "x").replace(/\s+/g, "").replace(/cm$/i, "")).filter((t) => /\d\s*x\s*\d/i.test(t));
  const items = split(l.item_size), pieces = split(l.piece_size);
  if (!items.length || items.length !== pieces.length) return null;
  return items.map((it, i) => `${it}(${pieces[i]}chips)`).join("; ");
}

type Crop = { blob: Blob; w: number; h: number; colours: { base: string; vein: string }; src?: Source };

// One CSV row per product in the template's column order, plus the image files it names. Each colour's
// pictures, codes and colour value travel in the extra "Variants" column so nothing is lost on re-upload.
export function buildRows(found: FoundProduct[], opts: { brand: string; collection: string; firstSerial: number; crops: Map<number, Crop> }) {
  const rows: Record<string, string>[] = [];
  const files: { name: string; blob: Blob; src?: Source }[] = [];
  const prefix = [slug(opts.brand), slug(opts.collection)].filter((s) => s !== "item").join("-") || "catalogue";
  const seen = new Set<string>();
  found.forEach((p, i) => {
    let base = `${prefix}-${slug(p.name)}`;
    while (seen.has(base)) base += "-2";
    seen.add(base);
    const named = new Map<number, string>(), imgs: string[] = [];
    const file = (id: number, name: string) => {
      if (id < 1) return null;
      if (named.has(id)) return named.get(id)!;
      const c = opts.crops.get(id); if (!c) return null;
      files.push({ name, blob: c.blob, src: c.src }); named.set(id, name); imgs.push(name); return name;
    };
    let room = 0;
    const variants = p.variants.map((v) => {
      const key = variantKey(v.colour, v.style);
      const face = file(v.face, `${base}-${key}-face.jpg`), sample = file(v.sample, `${base}-${key}-sample.jpg`);
      const photo = opts.crops.get(v.face) ?? opts.crops.get(v.sample);
      return {
        key, colour: v.colour, style: v.style || "Plain", codes: v.codes,
        hex: photo ? photo.colours.base : /^#[0-9a-f]{6}$/i.test(v.hex_hint) ? v.hex_hint.toUpperCase() : null,
        hex_source: photo ? "photo" : v.hex_hint ? "catalogue" : null,
        face, sample, sample_tiles: sample && v.sample_tiles_across > 0 && v.sample_tiles_down > 0 ? [v.sample_tiles_across, v.sample_tiles_down] : null,
        rooms: v.rooms.map((r) => file(r, `${base}-room-${++room}.jpg`)).filter(Boolean),
      };
    });
    const productRooms = p.rooms.map((r) => file(r, `${base}-room-${++room}.jpg`)).filter(Boolean);
    const thick = uniq(p.sizes.map((s) => s.thickness_mm.replace(/[^\d.]/g, ""))).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    const price = p.price.replace(/[^\d.]/g, "");
    const swatches = uniq(variants.map((v) => v.colour)).map((c) => { const v = variants.find((x) => x.colour === c && x.hex); return v ? `${c} (${v.hex})` : c; });
    rows.push({
      "Serial ID": `TIL-${String(opts.firstSerial + i).padStart(3, "0")}`,
      "Product Name": titleCase(p.name), "Description": p.description, "Material Type": p.material_type,
      "Finish": uniq([...p.finishes, ...p.sizes.map((s) => s.finish)]).join("; "), "Tier": "",
      "Thickness (mm)": thick.join("; "), "Slip Rating": p.slip_rating, "Edge Rating": p.edge_rating,
      "Price per Unit": price, "Availability": "", "Stock Quantity (SQM)": "", "Lead Time (Weeks)": "", "MOQ (SQM)": "",
      "Origin": p.origin, "Brand": p.brand || opts.brand, "Country of Origin": p.country_of_origin, "Price Unit": p.price_unit || "sqm",
      "Packaging": p.packaging,
      "Color Variant Details": swatches.join("; "),
      "Image Uploads": imgs.join("; "), "Certifications": p.certifications.join("; "), "Sustainability Tags": p.sustainability_tags.join("; "),
      "Size Options": sheetSizes(p) ?? uniq(p.sizes.map((s) => s.size.replace(/×/g, "x").replace(/\s+/g, ""))).join("; "), "Supplier": "",
      "Variants": JSON.stringify({ variants, rooms: productRooms }),
      "Layout": p.layout ? JSON.stringify(p.layout) : "",
    });
  });
  return { rows, files, columns: [...TEMPLATE_COLUMNS, "Variants", "Layout"] as readonly string[], prefix };
}
