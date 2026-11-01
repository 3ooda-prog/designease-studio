"use client";

import { useState } from "react";
import Papa from "papaparse";
import JSZip from "jszip";
import { createClient } from "@/lib/supabase/client";
import type { Found, PageInfo, Picture } from "@/lib/pdfCatalogue";

type Result = { csv: File; zip: File; count: number; images: number; notes: string[]; lowRes: number; meta: { brand: string; collection: string; year: string } };
const BATCH = 5, PARALLEL = 2;

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Drop a supplier PDF: pages are read here in the browser, Claude names the products and picks each one's
// pictures, then the bulk-upload CSV and image zip are built for download or straight into the upload form.
export default function PdfReader({ onUse }: { onUse: (r: Result) => void }) {
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = f.get("pdf") as File;
    const meta = { brand: String(f.get("brand") ?? "").trim(), collection: String(f.get("collection") ?? "").trim(), year: String(f.get("year") ?? "").trim() };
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

      const found: Found[] = [], notes: string[] = [];
      const byName = new Map<string, Found>();
      let doneB = 0;
      const ask = async (batch: PageInfo[]) => {
        const body = JSON.stringify({
          catalogue: [meta.brand, meta.collection, meta.year].filter(Boolean).join(" "), known: [...byName.keys()].slice(0, 200),
          pages: batch.map((p) => ({ page: p.page, jpeg: p.jpeg, text: p.text, pictures: p.pictures.map((x) => ({ id: x.id, w: Math.round(x.box[2] - x.box[0]), h: Math.round(x.box[3] - x.box[1]) })) })),
        });
        const r = await fetch("/api/catalogue/parse", { method: "POST", headers: { "Content-Type": "application/json" }, body });
        const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
        if (!r.ok) throw new Error(j.error ?? `Server error ${r.status}`);
        for (const p of j.products as Found[]) {
          const k = p.name.trim().toLowerCase(), have = byName.get(k);
          if (have) { have.room_images.push(...p.room_images); if (have.surface_image < 0) have.surface_image = p.surface_image; }
          else { byName.set(k, p); found.push(p); }
        }
        for (const m of j.more_images as { product_name: string; room_images: number[] }[]) byName.get(m.product_name.trim().toLowerCase())?.room_images.push(...m.room_images);
        notes.push(...(j.notes as string[]));
        setStep(`Claude has read ${++doneB} of ${batches.length} page groups… ${found.length} products so far`);
      };
      setStep(`Claude is reading ${useful.length} pages…`);
      for (let i = 0; i < batches.length; i += PARALLEL) await Promise.all(batches.slice(i, i + PARALLEL).map(ask));
      if (!found.length) throw new Error("No products were found in this PDF.");

      // keep only pictures that exist, once each per product
      found.forEach((p) => { p.room_images = [...new Set(p.room_images)].filter((x) => pictures.has(x) && x !== p.surface_image); if (!pictures.has(p.surface_image)) p.surface_image = -1; });
      const surfaceIds = new Set(found.map((p) => p.surface_image).filter((x) => x > 0));
      const wanted = [...new Set(found.flatMap((p) => [p.surface_image, ...p.room_images]).filter((x) => x > 0))].map((x) => pictures.get(x)!);
      setStep("Cutting product images at full resolution…");
      const crops = await lib.cropPictures(pdf, wanted, surfaceIds, (d, t) => setStep(`Cutting images: page ${d} of ${t}…`));

      // serial IDs continue from the last TIL number already in the marketplace
      const { data: serials } = await createClient().from("products").select("serial_id").like("serial_id", "TIL-%");
      const last = Math.max(26, ...(serials ?? []).map((s) => Number(s.serial_id.slice(4)) || 0));
      const { rows, files, columns, prefix } = lib.buildRows(found, { ...meta, firstSerial: last + 1, crops });
      const year = meta.year || String(new Date().getFullYear());
      const csvText = Papa.unparse({ fields: [...columns], data: rows.map((r) => columns.map((c) => r[c] ?? "")) });
      const csv = new File([csvText], `designease-bulk-upload-${prefix}-${year}.csv`, { type: "text/csv" });
      const zip = new JSZip(); files.forEach((x) => zip.file(x.name, x.blob));
      const zipFile = new File([await zip.generateAsync({ type: "blob" })], `${prefix}-${year}-product-images.zip`, { type: "application/zip" });
      const lowRes = [...surfaceIds].filter((x) => (crops.get(x)?.w ?? 0) < 1000).length;
      const noSurface = found.filter((p) => p.surface_image < 0).map((p) => p.name);
      if (noSurface.length) notes.push(`No surface swatch found for: ${noSurface.slice(0, 8).join(", ")}${noSurface.length > 8 ? "…" : ""}.`);
      setRes({ csv, zip: zipFile, count: rows.length, images: files.length, notes: [...new Set(notes)], lowRes, meta });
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
        <label className="fld"><span>Year</span><input name="year" inputMode="numeric" defaultValue={new Date().getFullYear()} /></label>
        <label className="drop full"><input type="file" name="pdf" accept="application/pdf,.pdf" required /><b>Catalogue PDF</b><span>Read in your browser; only page images and text are sent to Claude.</span></label>
      </div>
      {err && <p className="auth-msg err" role="alert">{err}</p>}
      <div className="adm-bar" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy}>{busy ? "Working…" : "Read catalogue"}</button>
        {step && <span className="prog" role="status">{step}</span>}
      </div>
      {res && (
        <div className="note" style={{ marginTop: 14 }}>
          <p><b>{res.count} products</b> and {res.images} images ready.{res.lowRes ? ` ${res.lowRes} surface image${res.lowRes > 1 ? "s are" : " is"} under 1000 px: ask the supplier for original face scans.` : ""}</p>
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
