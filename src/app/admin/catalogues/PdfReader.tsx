"use client";

import { useState } from "react";
import Papa from "papaparse";
import JSZip from "jszip";
import { createClient } from "@/lib/supabase/client";
import { checkCovers, cropBlob, usableBox } from "@/lib/coverCheck";
import { allRows } from "@/lib/allRows";
import { inferLayout, layoutLabel, normaliseLayout } from "@/lib/layout";
import type { PageInfo, Picture } from "@/lib/pdfCatalogue";
import type { CatalogueMeta, FoundProduct } from "@/lib/cataloguePrompt";

type Result = { csv: File; zip: File; pdf: File; count: number; variants: number; images: number; notes: string[]; lowRes: number; meta: CatalogueMeta };
const BATCH = 3, PARALLEL = 2; // small batches keep each Claude call inside the host's 60-second function limit

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Drop a supplier PDF: pages are read here in the browser, Claude names the products and picks each one's
// pictures, then the bulk-upload CSV and image zip are built for download or straight into the upload form.
export default function PdfReader({ onUse, endpoint = "/api/catalogue/parse" }: { onUse: (r: Result) => void; endpoint?: string }) {
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = f.get("pdf") as File;
    // what you typed wins; Claude fills the rest from the catalogue's cover and footers
    const typed = { brand: String(f.get("brand") ?? "").trim(), collection: String(f.get("collection") ?? "").trim(), year: String(f.get("year") ?? "").trim() };
    const meta: CatalogueMeta = { title: "", brand: typed.brand, collection: typed.collection, year: typed.year, category: "", manufacturer: "", manufacturer_country: "" };
    if (!file?.size) { setErr("Choose the catalogue PDF."); return; }
    setErr(""); setRes(null); setBusy(true);
    try {
      const lib = await import("@/lib/pdfCatalogue");
      const pdf = await lib.openPdf(file);
      let id = 0; const next = () => ++id;
      const pages: PageInfo[] = [];
      for (let n = 1; n <= pdf.numPages; n++) { setStep(`Reading page ${n} of ${pdf.numPages}…`); pages.push(await lib.readPage(pdf, n, next)); }
      const pictures = new Map<number, Picture>(pages.flatMap((p) => p.pictures.map((x) => [x.id, x] as const)));
      const useful = pages.filter((p) => p.pictures.length || p.text.length > 40);
      const batches: PageInfo[][] = [];
      for (let i = 0; i < useful.length; i += BATCH) batches.push(useful.slice(i, i + BATCH));

      const notes: string[] = [];
      const byName = new Map<string, FoundProduct>();
      const pagesOf = new Map<string, Set<number>>();
      let doneB = 0;
      const ask = async (batch: PageInfo[]) => {
        const body = JSON.stringify({
          catalogue: [meta.brand, meta.collection, meta.year].filter(Boolean).join(" "), known: [...byName.keys()].slice(0, 200),
          pages: batch.map((p) => ({ page: p.page, jpeg: p.jpeg, text: p.text, pictures: p.pictures.map((x) => ({ id: x.id, w: Math.round(x.box[2] - x.box[0]), h: Math.round(x.box[3] - x.box[1]) })) })),
        });
        const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body });
        const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
        // over the AI gateway's per-request size: read the batch one page at a time instead
        if (!r.ok && batch.length > 1 && /input_tokens_exceeded|size exceeds|too large/i.test(j.error ?? "")) {
          for (const one of batch) await ask([one]);
          return;
        }
        if (!r.ok) throw new Error(j.error ?? `Server error ${r.status}`);
        lib.mergeFound(byName, j.products as FoundProduct[]);
        for (const p of j.products as FoundProduct[]) { const k = p.name.trim().toLowerCase(); pagesOf.set(k, new Set([...(pagesOf.get(k) ?? []), ...batch.map((b) => b.page)])); }
        for (const [k, v] of Object.entries((j.catalogue ?? {}) as Partial<CatalogueMeta>)) if (v && !meta[k as keyof CatalogueMeta]) meta[k as keyof CatalogueMeta] = String(v).trim();
        notes.push(...(j.notes as string[]));
        setStep(`Claude has read ${++doneB} of ${batches.length} page groups… ${byName.size} products so far`);
      };
      setStep(`Claude is reading ${useful.length} pages…`);
      for (let i = 0; i < batches.length; i += PARALLEL) await Promise.all(batches.slice(i, i + PARALLEL).map(ask));
      const found = [...byName.values()];
      if (!found.length) throw new Error("No products were found in this PDF.");

      // a catalogue never shows a product without a picture: send any picture-less product's pages back to Claude
      const hasPicture = (p: FoundProduct) => p.rooms.length > 0 || p.variants.some((v) => v.face > 0 || v.sample > 0 || v.rooms.length > 0);
      const bare = found.filter((p) => !hasPicture(p));
      for (const [i, p] of bare.entries()) {
        setStep(`Finding pictures for ${p.name} (${i + 1} of ${bare.length})…`);
        const near = [...(pagesOf.get(p.name.trim().toLowerCase()) ?? [])];
        const pgs = pages.filter((pg) => near.some((n) => Math.abs(n - pg.page) <= 1) && pg.pictures.length).slice(0, 6);
        if (!pgs.length) continue;
        const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          catalogue: [meta.brand, meta.collection, meta.year].filter(Boolean).join(" "), known: [],
          focus: `The product "${p.name}" (colours: ${p.variants.map((v) => v.colour).join(", ") || "not listed"}) was found without any picture. It is on these pages. Pick its swatch, laid sample and room pictures by number.`,
          pages: pgs.map((x) => ({ page: x.page, jpeg: x.jpeg, text: x.text, pictures: x.pictures.map((q) => ({ id: q.id, w: Math.round(q.box[2] - q.box[0]), h: Math.round(q.box[3] - q.box[1]) })) })) }) });
        if (r.ok) lib.mergeFound(byName, ((await r.json()).products as FoundProduct[]).map((q) => ({ ...q, name: p.name })));
      }
      const stillBare = found.filter((p) => !hasPicture(p)).map((p) => p.name);
      if (stillBare.length) notes.push(`No picture could be matched to: ${stillBare.join(", ")}. Add one on the review page before publishing.`);

      // final pass: descriptions from all pages together, and only the notes that still apply
      setStep("Claude is writing the final descriptions…");
      const fr = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "finalise", products: found, notes, catalogue: [meta.brand, meta.collection, meta.year].filter(Boolean).join(" ") }) });
      if (fr.ok) {
        const fin = await fr.json() as { products: { name: string; description: string }[]; notes: string[] };
        fin.products.forEach((d) => { const p = byName.get(d.name.trim().toLowerCase()); if (p && d.description) p.description = d.description; });
        notes.length = 0; notes.push(...fin.notes);
      }

      // drop picture numbers that don't exist, then cut every picture a product or colour uses
      const ok = (x: number) => (pictures.has(x) ? x : -1);
      found.forEach((p) => {
        p.rooms = p.rooms.filter((x) => pictures.has(x));
        p.variants.forEach((v) => { v.face = ok(v.face); v.sample = ok(v.sample); v.rooms = v.rooms.filter((x) => pictures.has(x)); });
      });
      const faceIds = found.flatMap((p) => p.variants.map((v) => v.face)).filter((x) => x > 0);
      const wanted = [...new Set(found.flatMap((p) => [...p.rooms, ...p.variants.flatMap((v) => [v.face, v.sample, ...v.rooms])]).filter((x) => x > 0))].map((x) => pictures.get(x)!);
      setStep("Cutting product images at full resolution…");
      const crops = await lib.cropPictures(pdf, wanted, new Set(faceIds), (d, t) => setStep(`Cutting images: page ${d} of ${t}…`));

      // every colour's cover must be the tile itself: Claude checks each chosen close-up, staged shots are cut
      // down to the clean surface, and scenes or wrong pictures stop being covers
      const cands = new Map<number, string>(), sold = new Map<number, string>();
      found.forEach((p) => {
        const guess = inferLayout({ name: p.name, description: p.description, material: p.material_type, sizes: p.sizes.map((s) => s.size), priceUnit: p.price_unit });
        const label = layoutLabel(p.layout ? normaliseLayout(p.layout, guess.layout) : guess.layout);
        p.variants.forEach((v) => [v.face, v.sample].forEach((x) => { if (x > 0 && crops.has(x) && !cands.has(x)) { cands.set(x, `${p.name} ${v.colour}`); sold.set(x, label); } }));
      });
      const { verdicts, failed } = await checkCovers([...cands].map(([x, name]) => ({ key: String(x), name, layout: sold.get(x), blob: crops.get(x)!.blob })),
        (d, t) => setStep(`Claude is checking the tile close-ups: ${d} of ${t}…`));
      let cropped = 0, rejected = 0;
      for (const [k, v] of verdicts) {
        const x = Number(k), c = crops.get(x)!;
        if (v.kind === "crop" && usableBox(v.box)) {
          const blob = await cropBlob(c.blob, v.box), bm = await createImageBitmap(blob);
          crops.set(x, { blob, w: bm.width, h: bm.height, colours: lib.sampleColours(bm), src: c.src && lib.subSource(c.src, v.box) }); bm.close(); cropped++;
        }
        found.forEach((p) => p.variants.forEach((fv) => {
          const several = v.tiles_across * v.tiles_down > 1;
          if (v.kind === "reject" || (v.kind === "crop" && !usableBox(v.box))) {
            if (fv.face === x) fv.face = -1;
            if (fv.sample === x) fv.sample = -1;
            if (!/^wrong product/i.test(v.reason) && /room|scene|pool|interior|perspective/i.test(v.reason) && !fv.rooms.includes(x) && cands.get(x)?.startsWith(p.name)) fv.rooms.push(x);
          } else if (fv.face === x && several && fv.sample < 0) {
            fv.face = -1; fv.sample = x; fv.sample_tiles_across = v.tiles_across; fv.sample_tiles_down = v.tiles_down;
          }
        }));
        if (v.kind === "reject" || (v.kind === "crop" && !usableBox(v.box))) rejected++;
      }
      if (cropped || rejected) notes.push(`Cover check: ${cropped} close-up${cropped === 1 ? "" : "s"} cut down to the tile surface; ${rejected} picture${rejected === 1 ? " was" : "s were"} not a tile close-up and no longer lead${rejected === 1 ? "s" : ""} a card.`);
      if (failed) notes.push(`${failed} close-ups couldn't be checked by Claude; look at their covers on the review page.`);

      // serial IDs continue from the last TIL number already in the marketplace
      const sb = createClient();
      const serials = await allRows((a, b) => sb.from("products").select("serial_id").like("serial_id", "TIL-%").order("serial_id").range(a, b));
      const last = serials.reduce((m, s) => Math.max(m, Number(s.serial_id.slice(4)) || 0), 26);
      const { rows, files, columns, prefix } = lib.buildRows(found, { ...meta, firstSerial: last + 1, crops });
      const year = meta.year || String(new Date().getFullYear());
      const csvText = Papa.unparse({ fields: [...columns], data: rows.map((r) => columns.map((c) => r[c] ?? "")) });
      const csv = new File([csvText], `designease-bulk-upload-${prefix}-${year}.csv`, { type: "text/csv" });
      // where each picture was cut from travels in the zip, so the review page can show it on its page
      const zip = new JSZip(); files.forEach((x) => zip.file(x.name, x.blob));
      zip.file("sources.json", JSON.stringify(Object.fromEntries(files.filter((x) => x.src).map((x) => [x.name, x.src]))));
      const zipFile = new File([await zip.generateAsync({ type: "blob" })], `${prefix}-${year}-product-images.zip`, { type: "application/zip" });
      const lowRes = [...new Set(faceIds)].filter((x) => Math.min(crops.get(x)?.w ?? 0, crops.get(x)?.h ?? 0) < 400).length;
      const noPhoto = found.flatMap((p) => p.variants.filter((v) => v.face < 0 && v.sample < 0).map((v) => `${p.name} ${v.colour}${/^plain$/i.test(v.style) ? "" : ` ${v.style}`}`));
      if (noPhoto.length) notes.push(`No photo of its own for ${noPhoto.length} colour${noPhoto.length > 1 ? "s" : ""} (${noPhoto.slice(0, 6).join(", ")}${noPhoto.length > 6 ? "…" : ""}); they will show another colour's photo recoloured, marked as approximate.`);
      const variantCount = found.reduce((n, p) => n + p.variants.length, 0);
      setRes({ csv, zip: zipFile, pdf: file, count: rows.length, variants: variantCount, images: files.length, notes: [...new Set(notes)], lowRes, meta });
      setStep("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e)); setStep("");
    }
    setBusy(false);
  }

  return (
    <form className="sb-card" onSubmit={run}>
      <h3>Read a catalogue PDF</h3>
      <p className="dmeta" style={{ marginBottom: 12 }}>Drop the supplier&apos;s PDF. Claude reads every page, lists one row per product and cuts each product&apos;s surface and room pictures. You get the bulk-upload CSV and the image zip, ready to check and upload.</p>
      <div className="adm-form">
        <label className="fld"><span>Brand</span><input name="brand" placeholder="As printed, e.g. RAK Ceramics" /></label>
        <label className="fld"><span>Collection</span><input name="collection" placeholder="e.g. Maximus" /></label>
        <label className="fld"><span>Year</span><input name="year" inputMode="numeric" placeholder="This year if blank" /></label>
        <label className="drop full"><input type="file" name="pdf" accept="application/pdf,.pdf" required /><b>Catalogue PDF</b><span>Read in your browser; only page images and text are sent to Claude. Keep this tab open in front while it reads.</span></label>
      </div>
      {err && <p className="auth-msg err" role="alert">{err}</p>}
      <div className="adm-bar" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy}>{busy ? "Working…" : "Read catalogue"}</button>
        {step && <span className="prog" role="status">{step}</span>}
      </div>
      {res && (
        <div className="note" style={{ marginTop: 14 }}>
          <p><b>{res.count} products</b> with {res.variants} colours and styles, and {res.images} images ready.{res.lowRes ? ` ${res.lowRes} tile close-up${res.lowRes > 1 ? "s are" : " is"} under 400 px in the PDF: ask the supplier for original face scans.` : ""}</p>
          {res.notes.length > 0 && <ul className="iss" style={{ color: "var(--ink-2)" }}>{res.notes.slice(0, 12).map((n) => <li key={n}>{n}</li>)}</ul>}
          <div className="adm-bar" style={{ marginTop: 10 }}>
            <button type="button" className="btn sm ghostb" onClick={() => download(res.csv)}>Download CSV</button>
            <button type="button" className="btn sm ghostb" onClick={() => download(res.zip)}>Download images (.zip)</button>
            <button type="button" className="btn sm" onClick={() => onUse(res)}>Use these files below</button>
          </div>
        </div>
      )}
    </form>
  );
}
