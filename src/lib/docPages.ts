"use client";
// Turns a project document into small page pictures in the browser before Claude reads it. Drawing sets often embed
// each sheet as a full-resolution scan, so even one page sent as PDF can be over the AI gateway's request limit;
// a 1600 px JPEG of the same page is a fraction of the size and still legible.
import { openPdf } from "@/lib/pdfCatalogue";
import { choosePages, drawingSheets, PAGES_PER_PART } from "@/lib/pagePick";

const LONG_SIDE = 1600, QUALITY = 0.8, THUMB = 220;
export type PagePic = { page: number; data: string; media: "image/jpeg"; tag?: string; text?: string };
// what the designer says a page is; floor plans carry their storey ("plan:Mezzanine")
export type PageTags = Record<number, string>;
// a page printed sideways, upside down or mirrored, as the designer turned it to read the right way up
export type PageTurns = Record<number, { rot: number; mirror: boolean }>;

// draws the page onto a new canvas turned and mirrored as asked
function turned(src: HTMLCanvasElement, t?: { rot: number; mirror: boolean }) {
  if (!t || (!t.rot && !t.mirror)) return src;
  const side = t.rot % 180 !== 0;
  const c = document.createElement("canvas");
  c.width = side ? src.height : src.width; c.height = side ? src.width : src.height;
  const x = c.getContext("2d")!;
  x.translate(c.width / 2, c.height / 2);
  x.rotate((t.rot * Math.PI) / 180);
  if (t.mirror) x.scale(-1, 1);
  x.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

const toJpeg = (canvas: HTMLCanvasElement, q = QUALITY) => canvas.toDataURL("image/jpeg", q).split(",")[1];

export async function planPdf(file: File) {
  const pdf = await openPdf(file);
  const texts: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    texts.push(tc.items.map((i) => ("str" in i ? i.str : "")).join(" "));
  }
  const parts = choosePages(texts, pdf.numPages, file.size <= 3 * 1048576);
  // what each sheet of a drawing set is, so Claude is told it (the designer can still change it in the page picker)
  const sheets: PageTags = drawingSheets(texts);
  async function render(i: number, longSide: number) {
    const page = await pdf.getPage(i + 1);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: longSide / Math.max(vp1.width, vp1.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    return canvas;
  }
  async function pictures(pages: number[], tags: PageTags = sheets, turns: PageTurns = {}): Promise<PagePic[]> {
    const out: PagePic[] = [];
    // the page's printed words go too, so product names and codes on a board are read exactly
    for (const i of pages) out.push({ page: i, data: toJpeg(turned(await render(i, LONG_SIDE), turns[i])), media: "image/jpeg", ...(tags[i] ? { tag: tags[i] } : {}), ...(texts[i]?.trim() ? { text: texts[i].replace(/\s+/g, " ").trim().slice(0, 2000) } : {}) });
    return out;
  }
  // a small preview for choosing pages
  const thumb = async (i: number) => `data:image/jpeg;base64,${toJpeg(await render(i, THUMB), 0.7)}`;
  return { total: pdf.numPages, parts, pictures, thumb, sheets };
}
export type PdfPlan = Awaited<ReturnType<typeof planPdf>>;

// The designer's pick as parts to read: a floor plan goes on its own so Claude can study it, other pages in pairs.
export function partsFromTags(tags: PageTags) {
  const pages = Object.keys(tags).map(Number).filter((p) => tags[p]).sort((a, b) => a - b);
  const plans = pages.filter((p) => tags[p].startsWith("plan:")).map((p) => [p]);
  const rest = pages.filter((p) => !tags[p].startsWith("plan:"));
  const pairs: number[][] = [];
  for (let i = 0; i < rest.length; i += PAGES_PER_PART) pairs.push(rest.slice(i, i + PAGES_PER_PART));
  // the first part sets the document's title and type, so it starts with page 1 when that was picked
  return [...pairs, ...plans].sort((a, b) => a[0] - b[0]);
}

// A photo or scan uploaded on its own: scaled down the same way.
export async function shrinkImage(file: File): Promise<PagePic> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, LONG_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { page: 0, data: toJpeg(canvas), media: "image/jpeg" };
}
