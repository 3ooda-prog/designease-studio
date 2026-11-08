"use client";
// Re-checks the covers of products already in the marketplace: Claude confirms each colour's close-up is the tile
// itself, staged shots are cropped and stored under a close-up name, and scenes are renamed so they never lead a card.
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkCovers, cropBlob, usableBox, type Candidate, type Checked } from "@/lib/coverCheck";
import { isCloseUp, type Variant } from "@/lib/variants";
import { layoutLabel, type Layout } from "@/lib/layout";

export type CoverProduct = { id: string; serial_id: string; name: string; images: string[]; variants: Variant[]; layout?: Layout | null };
export type CoverChange = { serial_id: string; name: string; note: string };

const BUCKET = "product-images";
const MARK = `/object/public/${BUCKET}/`;
const pathOf = (url: string) => (url.includes(MARK) ? decodeURIComponent(url.split(MARK)[1].split("?")[0]) : null);
const renamed = (path: string, tag: string, ext?: string) => { const d = path.lastIndexOf("."); return `${d > 0 ? path.slice(0, d) : path}-${tag}${ext ?? (d > 0 ? path.slice(d) : ".jpg")}`; };
const ok = (x: Checked) => x.kind !== "reject" && !(x.kind === "crop" && !usableBox(x.box));
const several = (x: Checked) => x.tiles_across * x.tiles_down > 1;
const SCENE = /room|scene|pool|interior|perspective|furniture/i;
const WRONG = /^wrong product/i;

// The pictures to check for one product: each colour's own close-up, else the product's close-ups, else its first picture.
function candidates(p: CoverProduct) {
  const own = p.variants.flatMap((v) => [v.face, v.sample]).filter((x): x is string => !!x);
  if (own.length) return [...new Set(own)];
  const named = p.images.filter(isCloseUp);
  return named.length ? named : p.images.slice(0, 1);
}

export async function fixCovers(supabase: SupabaseClient, products: CoverProduct[], onProgress: (s: string) => void) {
  const cands: Candidate[] = [];
  let fetched = 0;
  const one = async (p: CoverProduct) => {
    for (const url of candidates(p)) {
      try { const r = await fetch(url); if (r.ok) cands.push({ key: `${p.id}|${url}`, name: p.name, layout: p.layout ? layoutLabel(p.layout) : undefined, blob: await r.blob() }); } catch { /* unreachable picture: left as it is */ }
    }
    onProgress(`Fetching covers: ${++fetched} of ${products.length} products…`);
  };
  for (let i = 0; i < products.length; i += 6) await Promise.all(products.slice(i, i + 6).map(one));
  const { verdicts, failed, lastError } = await checkCovers(cands, (d, t) => onProgress(`Claude is checking covers: ${d} of ${t}…`));
  const changes: CoverChange[] = [];
  const publicUrl = (path: string) => supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  for (const [i, p] of products.entries()) {
    onProgress(`Saving: ${i + 1} of ${products.length}…`);
    const mine = candidates(p).map((url) => ({ url, x: verdicts.get(`${p.id}|${url}`) })).filter((c): c is { url: string; x: Checked } => !!c.x);
    if (!mine.length) continue;
    const swap = new Map<string, string>(), notes: string[] = [];
    let newCover: { url: string; x: Checked } | null = null;
    for (const { url, x } of mine) {
      const path = pathOf(url);
      if (!ok(x)) {
        notes.push(`set aside: ${x.reason}`);
        // a close-up name on a scene would still lead the card: store it under a scene name instead
        if (path && isCloseUp(url)) {
          const to = renamed(path.replace(/-(face|sample|surface)\b/i, "-pic"), "scene");
          const { error } = await supabase.storage.from(BUCKET).copy(path, to);
          if (!error) swap.set(url, publicUrl(to));
        }
        continue;
      }
      if (x.kind === "crop" && path) {
        const src = cands.find((c) => c.key === `${p.id}|${url}`)!.blob;
        const to = renamed(path, `cover-${several(x) ? "sample" : "face"}`, ".jpg");
        const { error } = await supabase.storage.from(BUCKET).upload(to, await cropBlob(src, x.box), { upsert: true, contentType: "image/jpeg" });
        if (!error) { swap.set(url, publicUrl(to)); notes.push(`cropped to the tile: ${x.reason}`); }
      } else if (!isCloseUp(url) && path) {
        const to = renamed(path, `cover-${several(x) ? "sample" : "face"}`);
        const { error } = await supabase.storage.from(BUCKET).copy(path, to);
        if (!error) { swap.set(url, publicUrl(to)); notes.push(`now the cover: ${x.reason}`); }
      }
      newCover ??= { url: swap.get(url) ?? url, x };
    }
    const rejected = new Set(mine.filter((m) => !ok(m.x)).map((m) => m.url));
    // a picture of another product is taken off this one altogether, not kept as an extra photo
    const wrong = new Set(mine.filter((m) => WRONG.test(m.x.reason)).flatMap((m) => [m.url, swap.get(m.url) ?? m.url]));
    const variants = p.variants.map((v) => {
      const n = { ...v, rooms: [...v.rooms] };
      for (const slot of ["face", "sample"] as const) {
        const u = v[slot]; if (!u) continue;
        const x = verdicts.get(`${p.id}|${u}`);
        if (rejected.has(u)) { n[slot] = null; const s = swap.get(u) ?? u; if (x && SCENE.test(x.reason) && !wrong.has(u) && !n.rooms.includes(s)) n.rooms.push(s); continue; }
        const nu = swap.get(u) ?? u;
        if (slot === "face" && x && several(x) && !n.sample) { n.face = null; n.sample = nu; n.sample_tiles = [x.tiles_across, x.tiles_down]; }
        else n[slot] = nu;
      }
      n.rooms = n.rooms.filter((u) => !wrong.has(u));
      return n;
    });
    // scenes renamed away from a close-up name replace their old entry; new covers are added in front of the
    // originals, which stay as extra pictures
    const covers = mine.filter((m) => ok(m.x) && swap.has(m.url)).map((m) => swap.get(m.url)!);
    let images = p.images.filter((u) => !wrong.has(u)).map((u) => (rejected.has(u) ? swap.get(u) ?? u : u));
    images = [...new Set([...covers, ...images])];
    // no colour had a picture of its own: a checked cover goes first, so the card leads with it
    if (newCover && !variants.some((v) => v.face || v.sample)) images = [newCover.url, ...images.filter((u) => u !== newCover!.url)];
    const note = notes.length ? notes.join("; ") : "cover is the tile";
    const { error } = await supabase.from("products").update({ variants, images, cover_checked_at: new Date().toISOString(), cover_note: note, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (!error && notes.length) changes.push({ serial_id: p.serial_id, name: p.name, note });
  }
  return { changes, checked: new Set(cands.map((c) => c.key.split("|")[0])).size, failed, lastError };
}
