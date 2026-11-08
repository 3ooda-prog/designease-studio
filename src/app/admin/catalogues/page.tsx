"use client";

import { useRef, useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import PdfReader from "./PdfReader";
import type { CatalogueMeta } from "@/lib/cataloguePrompt";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import JSZip from "jszip";
import { createClient } from "@/lib/supabase/client";
import { checkColumns, mapRow, tidyMapped, type Mapped, type MatrixRow } from "@/lib/ingest";
import { checkCovers, cropBlob, usableBox, type Candidate, type Checked } from "@/lib/coverCheck";
import { isCloseUp } from "@/lib/variants";
import { layoutLabel } from "@/lib/layout";
import { subSource, SOURCE_PDF, SOURCES_JSON, type Sources } from "@/lib/pictureSource";

type Cat = { id: string; title: string; brand: string | null; collection: string | null; year: number | null; status: string; row_count: number; created_at: string; manufacturers: { name: string } | null };
type Named = { id: string; name: string };

const size = (f: File) => (f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`);
const CATEGORIES = ["tile", "stone", "timber", "paint", "cladding", "sanitary", "other"];
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const accepted = (x: Checked | undefined) => !!x && x.kind !== "reject" && !(x.kind === "crop" && !usableBox(x.box));
const several = (x: Checked) => x.tiles_across * x.tiles_down > 1;
const SCENE = /room|scene|pool|interior|perspective|furniture/i;
const WRONG = /^wrong product/i;

// The name a checked cover is stored under: a close-up name, so the marketplace knows it is the tile itself.
function coverName(file: string, x: Checked) {
  const dot = file.lastIndexOf("."), stem = dot > 0 ? file.slice(0, dot) : file, ext = dot > 0 ? file.slice(dot) : ".jpg";
  return `${stem}-cover-${several(x) ? "sample" : "face"}${x.kind === "crop" ? ".jpg" : ext}`;
}

// Applies Claude's cover verdicts to a row: covers that pass (cropped where needed) lead each colour, laid grids
// become samples, and scenes or wrong pictures stop being covers. Each change is written to the row's checks.
function applyCovers(m: Mapped, issues: string[], verdicts: Map<string, Checked>) {
  const coverFor = (k: string) => { const x = verdicts.get(k)!; return x.kind === "crop" || !isCloseUp(k) ? coverName(k, x) : k; };
  const cut: string[] = [], bad: string[] = [], dropped = new Set<string>(), wrong = new Set<string>(), added: string[] = [];
  m.variants = m.variants.map((v) => {
    const n = { ...v, rooms: [...v.rooms] };
    for (const slot of ["face", "sample"] as const) {
      const k = v[slot], x = k ? verdicts.get(k) : undefined;
      if (!k || !x) continue;
      if (!accepted(x)) { bad.push(x.reason); dropped.add(k); n[slot] = null; if (WRONG.test(x.reason)) wrong.add(k); else if (SCENE.test(x.reason) && !n.rooms.includes(k)) n.rooms.push(k); continue; }
      const nk = coverFor(k); if (nk !== k) added.push(nk); if (x.kind === "crop") cut.push(x.reason);
      if (slot === "face" && several(x) && !n.sample) { n.face = null; n.sample = nk; n.sample_tiles = [x.tiles_across, x.tiles_down]; }
      else n[slot] = nk;
    }
    return n;
  });
  // no colour has a picture of its own: the product's first picture becomes the cover if it shows the tile
  if (!m.variants.some((v) => v.face || v.sample)) {
    const k = m.images.find((i) => verdicts.has(i)), x = k ? verdicts.get(k) : undefined;
    if (k && x && accepted(x)) {
      const nk = coverFor(k); if (nk !== k) added.push(nk); if (x.kind === "crop") cut.push(x.reason);
      if (m.variants[0]) m.variants[0] = several(x) ? { ...m.variants[0], sample: nk, sample_tiles: [x.tiles_across, x.tiles_down] } : { ...m.variants[0], face: nk };
    } else if (k && x) { bad.push(x.reason); if (isCloseUp(k)) dropped.add(k); if (WRONG.test(x.reason)) wrong.add(k); }
  }
  // a picture of another product is taken off this one altogether; a scene stays as an extra photo
  m.variants = m.variants.map((v) => ({ ...v, rooms: v.rooms.filter((r) => !wrong.has(r)) }));
  m.images = [...new Set([...added, ...m.images.filter((i) => !wrong.has(i) && !(dropped.has(i) && isCloseUp(i)))])];
  m.cover_checked = true;
  if (cut.length) issues.push(`Cover cut down to the tile surface (${[...new Set(cut)].join(", ")})`);
  if (bad.length) issues.push(`${bad.length} picture${bad.length > 1 ? "s were" : " was"} not a tile close-up (${[...new Set(bad)].join(", ")}); not used as a cover`);
  if (!m.variants.some((v) => v.face || v.sample) && !m.images.some(isCloseUp)) issues.push("No tile close-up: the card shows a drawn tile until one is added");
}

export default function CataloguesPage() {
  const supabase = createClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState("");
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const [attached, setAttached] = useState<{ csv?: File; pdf?: File }>({});
  // a large catalogue's pictures can come as several zips, added one after another
  const [zips, setZips] = useState<File[]>([]);

  // the PDF reader's output goes straight into this form, as if the files had been chosen by hand
  function attachFromPdf(r: { csv: File; zip: File; pdf: File; meta: CatalogueMeta }) {
    const form = formRef.current; if (!form) return;
    const set = (name: string, v: string) => { const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null; if (el && v) el.value = v; };
    const m = r.meta;
    set("title", m.title || [m.brand, m.collection, m.year].filter(Boolean).join(" "));
    set("brand", m.brand); set("collection", m.collection); set("year", (m.year.match(/\d{4}/) ?? [""])[0]);
    if (CATEGORIES.includes(m.category.toLowerCase())) set("category", m.category.toLowerCase());
    const known = makers.find((x) => m.manufacturer && x.name.toLowerCase() === m.manufacturer.toLowerCase());
    if (known) set("maker", known.id); else { set("newMaker", m.manufacturer); set("makerCountry", m.manufacturer_country); }
    const attach = (name: string, file: File) => { const el = form.elements.namedItem(name) as HTMLInputElement; const dt = new DataTransfer(); dt.items.add(file); el.files = dt.files; };
    attach("csv", r.csv); attach("pdf", r.pdf);
    setAttached({ csv: r.csv, pdf: r.pdf }); setZips([r.zip]);
    setProg("The CSV, image zip and PDF are attached, and the details are filled in. Check them, then upload.");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const [data] = useLoad(async () => {
    const [c, s, m] = await Promise.all([
      supabase.from("catalogues").select("id, title, brand, collection, year, status, row_count, created_at, manufacturers(name)").order("created_at", { ascending: false }),
      supabase.from("suppliers").select("id, name").order("name"),
      supabase.from("manufacturers").select("id, name").order("name"),
    ]);
    return { cats: (c.data ?? []) as unknown as Cat[], suppliers: (s.data ?? []) as Named[], makers: (m.data ?? []) as Named[] };
  });
  const cats = data?.cats ?? null, suppliers = data?.suppliers ?? [], makers = data?.makers ?? [];

  // a profile typed in the form is reused when one of that name already exists (any letter case)
  async function findOrAdd(table: "suppliers" | "manufacturers", rec: { name: string; country: string | null; website: string | null }) {
    const { data: have } = await supabase.from(table).select("id").ilike("name", rec.name.replace(/[%_]/g, "\\$&")).limit(1);
    if (have?.[0]) return have[0].id as string;
    const { data, error } = await supabase.from(table).insert(rec).select("id").single();
    if (error) throw error;
    return data.id as string;
  }

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(""); setBusy(true);
    const f = new FormData(e.currentTarget);
    const csv = f.get("csv") as File;
    try {
      if (!csv?.size) throw new Error("Choose the bulk-upload CSV.");
      setProg("Reading the CSV…");
      const parsed = Papa.parse<Record<string, string>>(await csv.text(), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
      const { missing } = checkColumns(parsed.meta.fields ?? []);
      if (missing.length) throw new Error(`The CSV is missing template columns: ${missing.join(", ")}.`);
      const rows = parsed.data.filter((r) => !/^TIL-001$/i.test(r["Serial ID"] ?? "") || !/Carrara Bianco/i.test(r["Product Name"] ?? ""));
      if (!rows.length) throw new Error("The CSV has no product rows.");

      // every picture name across the zips, and the zip that holds it
      const zipNames = new Set<string>(), holder = new Map<string, JSZip>();
      // where each picture was cut from, when the zip came from the PDF reader
      const sources: Sources = {};
      for (const [i, zf] of zips.entries()) {
        setProg(`Opening image zip ${i + 1} of ${zips.length}…`);
        const z = await JSZip.loadAsync(zf);
        const sj = z.file(SOURCES_JSON);
        if (sj) Object.assign(sources, JSON.parse(await sj.async("string")) as Sources);
        z.forEach((path, entry) => {
          if (entry.dir || !/\.(jpe?g|png|webp)$/i.test(path)) return;
          const n = path.split("/").pop()!; zipNames.add(n); if (!holder.has(n)) holder.set(n, z);
        });
      }
      const zip = zips.length ? true : null;

      // manufacturer: pick an existing one or create it by name
      let manufacturer_id = (f.get("maker") as string) || null;
      const newMaker = (f.get("newMaker") as string)?.trim();
      if (!manufacturer_id && newMaker) {
        manufacturer_id = await findOrAdd("manufacturers", { name: newMaker, country: (f.get("makerCountry") as string) || null, website: (f.get("makerWebsite") as string) || null });
      }

      const { data: { user } } = await supabase.auth.getUser();
      const { data: cat, error: ce } = await supabase.from("catalogues").insert({
        title: f.get("title"), brand: f.get("brand") || null, collection: f.get("collection") || null,
        year: f.get("year") ? Number(f.get("year")) : new Date().getFullYear(), category: f.get("category"), manufacturer_id,
        status: "reviewing", row_count: rows.length, uploaded_by: user?.id,
      }).select("id").single();
      if (ce) throw ce;

      setProg("Saving the original files…");
      await supabase.storage.from("catalogues").upload(`${cat.id}/${csv.name}`, csv, { upsert: true });
      for (const zf of zips) await supabase.storage.from("catalogues").upload(`${cat.id}/${zf.name}`, zf, { upsert: true });
      const pdf = f.get("pdf") as File | null;
      if (pdf?.size) await supabase.storage.from("catalogues").upload(`${cat.id}/${SOURCE_PDF}`, pdf, { upsert: true, contentType: "application/pdf" });

      setProg("Checking each row…");
      const serials = rows.map((r) => r["Serial ID"]).filter(Boolean);
      const [{ data: matrix }, existing] = await Promise.all([
        supabase.from("price_matrix").select("category, material_type, origin_country, tier, typical_bhd, active"),
        Promise.all(chunks(serials, 300).map((c) => supabase.from("products").select("serial_id, name").in("serial_id", c))).then((rs) => rs.flatMap((r) => r.data ?? [])),
      ]);
      const mappedRows = rows.map((raw) => ({ raw, ...mapRow(raw, zip ? zipNames : null, (matrix ?? []) as MatrixRow[]) }));

      // covers: each colour's close-up (or, with none, the product's first picture) is checked by Claude before upload
      const entryOf = (name: string) => holder.get(name)!.file(new RegExp(`(^|/)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`))[0];
      const verdicts = new Map<string, Checked>(), extra = new Map<string, Blob>();
      if (zip && f.get("checkCovers")) {
        const want = new Map<string, string>(), sold = new Map<string, string>();
        for (const { mapped: m } of mappedRows) {
          const own = m.variants.flatMap((v) => [v.face, v.sample]).filter((x): x is string => !!x && zipNames.has(x));
          const named = m.images.filter((x) => isCloseUp(x) && zipNames.has(x));
          (own.length ? own : named.length ? named : m.images.filter((x) => zipNames.has(x)).slice(0, 1)).forEach((x) => { if (!want.has(x)) { want.set(x, m.name); sold.set(x, layoutLabel(m.layout)); } });
        }
        const cands: Candidate[] = [];
        for (const [key, name] of want) cands.push({ key, name, layout: sold.get(key), blob: await entryOf(key).async("blob") });
        const { verdicts: v, failed } = await checkCovers(cands, (d, t) => setProg(`Claude is checking the tile covers: ${d} of ${t}…`));
        v.forEach((x, k) => verdicts.set(k, x));
        for (const [k, x] of verdicts) {
          // a cover is stored under a close-up name, cropped first when Claude found a clean area inside a staged shot
          if (x.kind === "reject" || (x.kind === "crop" && !usableBox(x.box))) continue;
          if (x.kind === "crop" || !isCloseUp(k)) {
            const src = cands.find((c) => c.key === k)!.blob;
            extra.set(coverName(k, x), x.kind === "crop" ? await cropBlob(src, x.box) : src);
            if (sources[k]) sources[coverName(k, x)] = x.kind === "crop" ? subSource(sources[k], x.box) : sources[k];
          }
        }
        if (failed) setProg(`${failed} covers couldn't be checked; they are marked on the review page.`);
      }

      if (Object.keys(sources).length) await supabase.storage.from("catalogues").upload(`${cat.id}/${SOURCES_JSON}`, new Blob([JSON.stringify(sources)], { type: "application/json" }), { upsert: true, contentType: "application/json" });

      if (zip) {
        const names = [...zipNames];
        let i = 0;
        const put = async (name: string, blob: Blob) => {
          const { error } = await supabase.storage.from("product-images").upload(`${cat.id}/${name}`, blob, { upsert: true, contentType: MIME[name.split(".").pop()!.toLowerCase()] });
          if (error) throw new Error(`Couldn't upload ${name}: ${error.message}`);
        };
        const total = names.length + extra.size;
        const work = [...names.map((n) => async () => put(n, await entryOf(n).async("blob"))), ...[...extra].map(([n, b]) => () => put(n, b))];
        for (const batch of chunks(work, 6)) { await Promise.all(batch.map((w) => w())); i += batch.length; setProg(`Uploading images ${i} of ${total}…`); }
      }

      const taken = new Map(existing.map((p) => [p.serial_id, p.name]));
      const known = new Set(suppliers.map((s) => s.name.toLowerCase()));
      const seen = new Set<string>();
      if (verdicts.size) mappedRows.forEach(({ mapped, issues }) => applyCovers(mapped, issues, verdicts));
      // a step, trim or bullnose shown only as a technical drawing takes the surface of its series' tile, so it isn't
      // drawn white from the page; the reviewer sees which tile it came from
      const tidied = tidyMapped(mappedRows.map((r) => r.mapped));
      const staged = mappedRows.map(({ raw, mapped, issues }, row_index) => {
        (tidied.get(mapped.serial_id) ?? []).filter((n) => /^(surface from|white page)/.test(n)).forEach((n) => issues.push(`Only a drawing of this piece: ${n}`));
        if (taken.has(mapped.serial_id)) issues.push(`Serial ID already used by "${taken.get(mapped.serial_id)}"; publishing updates it`);
        if (seen.has(mapped.serial_id)) issues.push("Serial ID repeated in this CSV");
        seen.add(mapped.serial_id);
        if (mapped.supplier_name && !known.has(mapped.supplier_name.toLowerCase())) issues.push(`Supplier "${mapped.supplier_name}" is not in the supplier list yet`);
        if (!zip && mapped.images.length) issues.push("No image zip uploaded");
        return { catalogue_id: cat.id, row_index, raw, mapped, issues };
      });
      let saved = 0;
      for (const c of chunks(staged, 250)) {
        const { error: re } = await supabase.from("ingest_rows").insert(c);
        if (re) throw re;
        setProg(`Saving rows for review: ${saved += c.length} of ${staged.length}…`);
      }

      // the supplier named in the CSV (or typed as new) is linked along with the ones ticked
      const sup = new Set(picked);
      const newSup = (f.get("newSupplier") as string)?.trim();
      if (newSup) {
        sup.add(await findOrAdd("suppliers", { name: newSup, country: (f.get("supplierCountry") as string) || null, website: (f.get("supplierWebsite") as string) || null }));
      }
      if (sup.size) await supabase.from("catalogue_suppliers").insert([...sup].map((supplier_id) => ({ catalogue_id: cat.id, supplier_id })));

      router.push(`/admin/catalogues/${cat.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
      setBusy(false); setProg("");
    }
  }

  return (
    <>
      <div className="adm-h">
        <div><h2>Catalogues</h2><p>Drop a supplier PDF to have the bulk-upload CSV and image zip made for you, or upload ones you already have. Rows are checked and held for review; nothing reaches the marketplace until you publish it.</p></div>
      </div>
      <PdfReader onUse={attachFromPdf} />
      <div className="adm-grid">
        <form className="sb-card" onSubmit={upload} ref={formRef}>
          <h3>Upload a catalogue</h3>
          <div className="adm-form">
            <label className="fld full"><span>Catalogue title</span><input name="title" required placeholder="e.g. RAK Maximus 2026" /></label>
            <label className="fld"><span>Brand</span><input name="brand" /></label>
            <label className="fld"><span>Collection</span><input name="collection" /></label>
            <label className="fld"><span>Year</span><input name="year" inputMode="numeric" placeholder="This year if blank" /></label>
            <label className="fld"><span>Category</span><select name="category" defaultValue="tile">{CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
            <label className="fld"><span>Manufacturer</span><select name="maker" defaultValue=""><option value="">New or not listed</option>{makers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            <label className="fld"><span>New manufacturer name</span><input name="newMaker" placeholder="Leave blank if picked" /></label>
            <label className="fld"><span>Manufacturer country</span><input name="makerCountry" placeholder="e.g. Spain" /></label>
            <label className="fld"><span>Manufacturer website</span><input name="makerWebsite" type="url" placeholder="https://" /></label>
            <div className="fld full"><span>Suppliers who stock this line</span>
              {suppliers.length ? (
                <div className="chk">{suppliers.map((s) => (
                  <label key={s.id}><input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />{s.name}</label>
                ))}</div>
              ) : <small className="dmeta">No suppliers yet. Add one below, or on the <Link className="linkb" href="/admin/suppliers">suppliers page</Link>.</small>}
            </div>
            <label className="fld"><span>New supplier name</span><input name="newSupplier" placeholder="Leave blank if ticked above" /></label>
            <label className="fld"><span>Supplier country</span><input name="supplierCountry" defaultValue="Bahrain" /></label>
            <label className="fld full"><span>Supplier website</span><input name="supplierWebsite" type="url" placeholder="https://" /></label>
            <label className={`drop full${attached.csv ? " got" : ""}`}><input type="file" name="csv" accept=".csv,text/csv" required onChange={(e) => setAttached((a) => ({ ...a, csv: e.target.files?.[0] }))} /><b>{attached.csv ? `Attached: ${attached.csv.name}` : "Bulk-upload CSV"}</b><span>{attached.csv ? `${size(attached.csv)}. Click to choose a different file.` : "The 25 template columns, one row per product."}</span></label>
            <a className="linkb full" href="/templates/designease-bulk-template.csv" download>Download the blank template</a>
            <label className={`drop full${zips.length ? " got" : ""}`}>
              <input type="file" name="zips" accept=".zip,application/zip" multiple aria-label="Product images (zip)" onChange={(e) => {
                const add = [...(e.target.files ?? [])];
                setZips((z) => [...z, ...add.filter((f) => !z.some((x) => x.name === f.name && x.size === f.size))]);
                e.target.value = "";
              }} />
              <b>{zips.length ? `${zips.length} image zip${zips.length > 1 ? "s" : ""} attached` : "Product images (zip)"}</b>
              <span>{zips.length ? `${size(new File(zips, "all"))} in all. Click to add more zips.` : "Optional. Surface and room images named as in the Image Uploads column; several zips can be added."}</span>
            </label>
            {zips.length > 0 && (
              <ul className="full" style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--ink-2)" }}>
                {zips.map((z) => <li key={z.name + z.size}>{z.name} ({size(z)}) <button type="button" className="linkb" onClick={() => setZips((l) => l.filter((x) => x !== z))}>Remove</button></li>)}
              </ul>
            )}
            <label className={`drop full${attached.pdf ? " got" : ""}`}><input type="file" name="pdf" accept="application/pdf,.pdf" onChange={(e) => setAttached((a) => ({ ...a, pdf: e.target.files?.[0] }))} /><b>{attached.pdf ? `Attached: ${attached.pdf.name}` : "Catalogue PDF"}</b><span>{attached.pdf ? `${size(attached.pdf)}. Kept with the catalogue so each picture can be seen on its page and re-framed.` : "Optional. With a zip from the PDF reader, the review page shows where each picture was cut from and lets you move the frame."}</span></label>
            <label className="chk full"><span><input type="checkbox" name="checkCovers" defaultChecked /> Have Claude check each cover is the tile itself (crops staged shots, sets scenes aside)</span></label>
          </div>
          {err && <p className="auth-msg err" role="alert">{err}</p>}
          <div className="adm-bar" style={{ marginTop: 14 }}>
            <button className="btn" disabled={busy}>{busy ? "Working…" : "Upload and check"}</button>
            {prog && <span className="prog" role="status">{prog}</span>}
          </div>
        </form>

        <div className="sb-card">
          <h3>Uploaded</h3>
          {cats === null ? <Loader size="inline" /> : cats.length === 0 ? <p className="empty">No catalogues yet.</p> : (
            <div className="tblwrap"><table className="ptable" style={{ minWidth: 0 }}>
              <thead><tr><th>Catalogue</th><th>Products</th><th>Status</th><th></th></tr></thead>
              <tbody>{cats.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.title}</b><small>{[c.brand, c.collection, c.year, c.manufacturers?.name].filter(Boolean).join(" · ")}</small></td>
                  <td>{c.row_count}</td>
                  <td><span className={`st ${c.status}`}>{c.status}</span></td>
                  <td className="r"><Link className="linkb" href={`/admin/catalogues/${c.id}`}>{c.status === "reviewing" ? "Review" : "Open"}</Link></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      </div>
    </>
  );
}
