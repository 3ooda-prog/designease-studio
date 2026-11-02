"use client";
// Turns a project document into small page pictures in the browser before Claude reads it. Drawing sets often embed
// each sheet as a full-resolution scan, so even one page sent as PDF can be over the AI gateway's request limit;
// a 1600 px JPEG of the same page is a fraction of the size and still legible.
import { openPdf } from "@/lib/pdfCatalogue";
import { choosePages } from "@/lib/pagePick";

const LONG_SIDE = 1600, QUALITY = 0.8;
export type PagePic = { page: number; data: string; media: "image/jpeg" };

const toJpeg = (canvas: HTMLCanvasElement) => canvas.toDataURL("image/jpeg", QUALITY).split(",")[1];

export async function planPdf(file: File) {
  const pdf = await openPdf(file);
  const texts: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    texts.push(tc.items.map((i) => ("str" in i ? i.str : "")).join(" "));
  }
  const parts = choosePages(texts, pdf.numPages, file.size <= 3 * 1048576);
  async function pictures(pages: number[]): Promise<PagePic[]> {
    const out: PagePic[] = [];
    for (const i of pages) {
      const page = await pdf.getPage(i + 1);
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: LONG_SIDE / Math.max(vp1.width, vp1.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      out.push({ page: i, data: toJpeg(canvas), media: "image/jpeg" });
    }
    return out;
  }
  return { total: pdf.numPages, parts, pictures };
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
