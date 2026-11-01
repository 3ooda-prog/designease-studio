"use client";
// Reads a supplier catalogue PDF in the browser: page text, where each picture sits, marked-up page images
// for Claude, and full-resolution crops once Claude has said which picture belongs to which product.
// Follows the catalogue-ingest skill (reference/designease-catalogue-ingest-skill.zip).
import * as pdfjs from "pdfjs-dist";
import { TEMPLATE_COLUMNS } from "@/lib/ingest";

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
}

export type Picture = { id: number; page: number; box: [number, number, number, number]; srcW: number; srcH: number };
export type PageInfo = { page: number; text: string; jpeg: string; pictures: Picture[] };
export type Found = {
  name: string; description: string; material_type: string; finishes: string[];
  sizes: { size: string; thickness_mm: string; finish: string; code: string }[];
  slip_rating: string; edge_rating: string; origin: string; country_of_origin: string; brand: string; price: string; price_unit: string;
  packaging: string; shades: string[]; certifications: string[]; sustainability_tags: string[]; surface_image: number; room_images: number[];
};
type Pdf = Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;

export const openPdf = async (file: File) => pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;

const MIN_PT = 60;      // ignore logos and icons smaller than this (PDF points)
const THUMB_W = 1100;   // width of the page image sent to Claude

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
  const scale = THUMB_W / vp1.width;
  const [{ canvas }, boxes, text] = await Promise.all([render(pdf, n, scale), pictureBoxes(page), page.getTextContent()]);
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
  const str = text.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " ").trim();
  return { page: n, text: str, jpeg, pictures };
}

// Crops at the picture's own resolution (never downsampled), inset a few pixels to drop borders.
export async function cropPictures(pdf: Pdf, wanted: Picture[], squareIds: Set<number>, onPage?: (done: number, total: number) => void) {
  const byPage = new Map<number, Picture[]>();
  wanted.forEach((p) => byPage.set(p.page, [...(byPage.get(p.page) ?? []), p]));
  const out = new Map<number, { blob: Blob; w: number; h: number; colours: { base: string; vein: string } }>();
  let done = 0;
  for (const [n, pics] of byPage) {
    const page = await pdf.getPage(n);
    const w1 = page.getViewport({ scale: 1 }).width;
    // native resolution of the sharpest picture on the page, capped to keep the canvas within browser limits
    const native = Math.max(2, ...pics.map((p) => (p.srcW ? p.srcW / (p.box[2] - p.box[0]) : 2)));
    const scale = Math.min(native, 7000 / w1, 4);
    const { canvas } = await render(pdf, n, scale);
    for (const p of pics) {
      let [x0, y0, x1, y1] = p.box.map((v) => Math.round(v * scale));
      x0 += 4; y0 += 4; x1 -= 4; y1 -= 4;
      let w = x1 - x0, h = y1 - y0;
      if (squareIds.has(p.id)) { const s = Math.min(w, h); x0 += Math.floor((w - s) / 2); y0 += Math.floor((h - s) / 2); w = h = s; }
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d")!.drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.93));
      out.set(p.id, { blob, w, h, colours: sampleColours(c) });
    }
    onPage?.(++done, byPage.size);
  }
  return out;
}

// Base colour from the mid-tones; vein from whichever extreme sits furthest from it (the skill's method).
function sampleColours(c: HTMLCanvasElement) {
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

// One CSV row per product in the template's column order, plus the image files it names.
export function buildRows(found: Found[], opts: { brand: string; collection: string; firstSerial: number; crops: Map<number, { blob: Blob; colours: { base: string; vein: string } }> }) {
  const rows: Record<string, string>[] = [];
  const files: { name: string; blob: Blob }[] = [];
  const prefix = [slug(opts.brand), slug(opts.collection)].filter((s) => s !== "item").join("-") || "catalogue";
  const seen = new Set<string>();
  found.forEach((p, i) => {
    let base = `${prefix}-${slug(p.name)}`;
    while (seen.has(base)) base += "-2";
    seen.add(base);
    const imgs: string[] = [];
    const surf = opts.crops.get(p.surface_image);
    if (surf) { const f = `${base}-surface.jpg`; files.push({ name: f, blob: surf.blob }); imgs.push(f); }
    p.room_images.forEach((id, k) => { const c = opts.crops.get(id); if (c) { const f = `${base}-room-${k + 1}.jpg`; files.push({ name: f, blob: c.blob }); imgs.push(f); } });
    const thick = uniq(p.sizes.map((s) => s.thickness_mm.replace(/[^\d.]/g, ""))).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    const price = p.price.replace(/[^\d.]/g, "");
    rows.push({
      "Serial ID": `TIL-${String(opts.firstSerial + i).padStart(3, "0")}`,
      "Product Name": titleCase(p.name), "Description": p.description, "Material Type": p.material_type,
      "Finish": uniq([...p.finishes, ...p.sizes.map((s) => s.finish)]).join("; "), "Tier": "",
      "Thickness (mm)": thick.join("; "), "Slip Rating": p.slip_rating, "Edge Rating": p.edge_rating,
      "Price per Unit": price, "Availability": "", "Stock Quantity (SQM)": "", "Lead Time (Weeks)": "", "MOQ (SQM)": "",
      "Origin": p.origin, "Brand": p.brand || opts.brand, "Country of Origin": p.country_of_origin, "Price Unit": p.price_unit || "sqm",
      "Packaging": p.packaging,
      "Color Variant Details": surf ? `Base (${surf.colours.base}); Vein (${surf.colours.vein})` : "",
      "Image Uploads": imgs.join("; "), "Certifications": p.certifications.join("; "), "Sustainability Tags": p.sustainability_tags.join("; "),
      "Size Options": uniq(p.sizes.map((s) => s.size.replace(/×/g, "x").replace(/\s+/g, ""))).join("; "), "Supplier": "",
    });
  });
  return { rows, files, columns: TEMPLATE_COLUMNS as readonly string[], prefix };
}
