"use client";
// Checks cover pictures with Claude before they lead a product card, in the browser: each candidate is sent as
// a small thumbnail, and a staged shot is cropped to its clean surface at full resolution here.
import type { CoverItem, CoverVerdict } from "@/lib/coverPrompt";

const THUMB = 448, PER_CALL = 12, PARALLEL = 3;

async function bitmap(blob: Blob) {
  return createImageBitmap(blob);
}

async function thumb(blob: Blob) {
  const b = await bitmap(blob);
  const k = Math.min(1, THUMB / Math.max(b.width, b.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c.toDataURL("image/jpeg", 0.8).split(",")[1];
}

export type Candidate = { key: string; name: string; blob: Blob; layout?: string };
export type Checked = CoverVerdict & { key: string };

// Returns one verdict per candidate; a candidate whose batch fails comes back undefined (left as it was).
export async function checkCovers(list: Candidate[], onProgress?: (done: number, total: number) => void, endpoint = "/api/catalogue/covers") {
  const out = new Map<string, Checked>();
  const batches: Candidate[][] = [];
  for (let i = 0; i < list.length; i += PER_CALL) batches.push(list.slice(i, i + PER_CALL));
  let done = 0, failed = 0, lastError = "";
  const run = async (batch: Candidate[]) => {
    const images: CoverItem[] = await Promise.all(batch.map(async (c, i) => ({ id: i + 1, name: c.name, layout: c.layout, jpeg: await thumb(c.blob) })));
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images }) });
      const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
      if (r.ok) { (j.pictures as CoverVerdict[]).forEach((v) => { const c = batch[v.id - 1]; if (c) out.set(c.key, { ...v, key: c.key }); }); break; }
      lastError = j.error ?? `Server error ${r.status}`;
      if (r.status === 403 || r.status === 503) throw new Error(lastError);
      if (attempt === 2) failed += batch.length; else await new Promise((s) => setTimeout(s, 4000 * (attempt + 1)));
    }
    onProgress?.(done += batch.length, list.length);
  };
  for (let i = 0; i < batches.length; i += PARALLEL) await Promise.all(batches.slice(i, i + PARALLEL).map(run));
  return { verdicts: out, failed, lastError };
}

// Cuts the clean area Claude marked, at the picture's own resolution.
export async function cropBlob(blob: Blob, box: number[]) {
  const b = await bitmap(blob);
  const [l, t, r, d] = box.map((v) => Math.min(1, Math.max(0, v)));
  const x = Math.round(l * b.width), y = Math.round(t * b.height);
  const w = Math.max(8, Math.round((r - l) * b.width)), h = Math.max(8, Math.round((d - t) * b.height));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(b, x, y, w, h, 0, 0, w, h);
  b.close();
  return new Promise<Blob>((res) => c.toBlob((o) => res(o!), "image/jpeg", 0.93));
}

// A crop box is only trusted when it keeps a real share of the picture and is the right way round.
export const usableBox = (box: number[]) => box.length === 4 && box[2] - box[0] > 0.3 && box[3] - box[1] > 0.3;
