"use client";

// Bahraini title deeds carry a QR code that opens the Survey and Land Registration Bureau's own record of the deed.
// After a deed is read, its first pages are scanned in the browser for that code and the link is sent to the server,
// which checks the deed against the registry. The barcode engine is served from /vendor, not fetched from the web.
import { openPdf } from "@/lib/pdfCatalogue";

export const REGISTRY_HOST = "td.slrb.gov.bh";

async function pageImages(file: Blob, maxPages = 3): Promise<ImageData[]> {
  const draw = (src: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(src, 0, 0, w, h);
    return x.getImageData(0, 0, w, h);
  };
  if (file.type.startsWith("image/")) {
    const bmp = await createImageBitmap(file);
    return [draw(bmp, bmp.width, bmp.height)];
  }
  const pdf = await openPdf(file as File);
  const out: ImageData[] = [];
  for (let n = 1; n <= Math.min(maxPages, pdf.numPages); n++) {
    const page = await pdf.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    // about 1,800 px on the long side: enough for a QR printed a few centimetres across, and quick to scan
    const vp = page.getViewport({ scale: 1800 / Math.max(vp1.width, vp1.height) });
    const c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    out.push(ctx.getImageData(0, 0, c.width, c.height));
  }
  return out;
}

// the registry link printed on the deed, if there is one
export async function findRegistryLink(file: Blob): Promise<string | null> {
  const z = await import("zxing-wasm/reader");
  z.setZXingModuleOverrides({ locateFile: (p: string) => (p.endsWith(".wasm") ? `/vendor/${p}` : p) });
  for (const img of await pageImages(file)) {
    // an interrupted engine download is forgotten, so the next try fetches it again
    const found = await z.readBarcodesFromImageData(img, { tryHarder: true, formats: ["QRCode"], maxNumberOfSymbols: 4 }).catch((e) => { z.purgeZXingModule(); throw e; });
    for (const b of found) {
      try { if (new URL(b.text).hostname === REGISTRY_HOST) return b.text; } catch { /* not a link */ }
    }
  }
  return null;
}

// scan the deed and ask the server to check it; the file is the upload, or fetched again for a deed already filed
export async function checkWithRegistry(documentId: string, file?: Blob) {
  const blob = file ?? await fetch(`/api/documents/${documentId}?file=1`).then((r) => (r.ok ? r.blob() : null));
  if (!blob) return { ok: false as const, error: "The deed's file couldn't be opened." };
  const url = await findRegistryLink(blob);
  if (!url) return { ok: false as const, error: "No land registry QR code was found on the deed." };
  const r = await fetch(`/api/documents/${documentId}/registry`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
  const j = await r.json().catch(() => ({ ok: false, error: `Server error ${r.status}` }));
  return j as { ok: boolean; error?: string; summary?: string; matches?: boolean };
}
