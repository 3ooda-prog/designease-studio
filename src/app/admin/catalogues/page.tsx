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
import { checkColumns, mapRow, type MatrixRow } from "@/lib/ingest";

type Cat = { id: string; title: string; brand: string | null; collection: string | null; year: number | null; status: string; row_count: number; created_at: string; manufacturers: { name: string } | null };
type Named = { id: string; name: string };

const size = (f: File) => (f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`);
const CATEGORIES = ["tile", "stone", "timber", "paint", "cladding", "sanitary", "other"];
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export default function CataloguesPage() {
  const supabase = createClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState("");
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const [attached, setAttached] = useState<{ csv?: File; zip?: File }>({});

  // the PDF reader's output goes straight into this form, as if the files had been chosen by hand
  function attachFromPdf(r: { csv: File; zip: File; meta: CatalogueMeta }) {
    const form = formRef.current; if (!form) return;
    const set = (name: string, v: string) => { const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null; if (el && v) el.value = v; };
    const m = r.meta;
    set("title", m.title || [m.brand, m.collection, m.year].filter(Boolean).join(" "));
    set("brand", m.brand); set("collection", m.collection); set("year", (m.year.match(/d{4}/) ?? [""])[0]);
    if (CATEGORIES.includes(m.category.toLowerCase())) set("category", m.category.toLowerCase());
    const known = makers.find((x) => m.manufacturer && x.name.toLowerCase() === m.manufacturer.toLowerCase());
    if (known) set("maker", known.id); else { set("newMaker", m.manufacturer); set("makerCountry", m.manufacturer_country); }
    const attach = (name: string, file: File) => { const el = form.elements.namedItem(name) as HTMLInputElement; const dt = new DataTransfer(); dt.items.add(file); el.files = dt.files; };
    attach("csv", r.csv); attach("zip", r.zip);
    setAttached({ csv: r.csv, zip: r.zip });
    setProg("The CSV and image zip from the PDF are attached, and the details are filled in. Check them, then upload.");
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

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(""); setBusy(true);
    const f = new FormData(e.currentTarget);
    const csv = f.get("csv") as File, zipFile = f.get("zip") as File;
    try {
      if (!csv?.size) throw new Error("Choose the bulk-upload CSV.");
      setProg("Reading the CSV…");
      const parsed = Papa.parse<Record<string, string>>(await csv.text(), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
      const { missing } = checkColumns(parsed.meta.fields ?? []);
      if (missing.length) throw new Error(`The CSV is missing template columns: ${missing.join(", ")}.`);
      const rows = parsed.data.filter((r) => !/^TIL-001$/i.test(r["Serial ID"] ?? "") || !/Carrara Bianco/i.test(r["Product Name"] ?? ""));
      if (!rows.length) throw new Error("The CSV has no product rows.");

      let zip: JSZip | null = null; const zipNames = new Set<string>();
      if (zipFile?.size) {
        setProg("Opening the image zip…");
        zip = await JSZip.loadAsync(zipFile);
        zip.forEach((path, entry) => { if (!entry.dir && /\.(jpe?g|png|webp)$/i.test(path)) zipNames.add(path.split("/").pop()!); });
      }

      // manufacturer: pick an existing one or create it by name
      let manufacturer_id = (f.get("maker") as string) || null;
      const newMaker = (f.get("newMaker") as string)?.trim();
      if (!manufacturer_id && newMaker) {
        const { data, error } = await supabase.from("manufacturers").insert({ name: newMaker, country: (f.get("makerCountry") as string) || null }).select("id").single();
        if (error) throw error; manufacturer_id = data.id;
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
      if (zipFile?.size) await supabase.storage.from("catalogues").upload(`${cat.id}/${zipFile.name}`, zipFile, { upsert: true });

      if (zip) {
        let i = 0;
        for (const name of zipNames) {
          i++; setProg(`Uploading images ${i} of ${zipNames.size}…`);
          const entry = zip.file(new RegExp(`(^|/)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`))[0];
          const blob = await entry.async("blob");
          await supabase.storage.from("product-images").upload(`${cat.id}/${name}`, blob, { upsert: true, contentType: MIME[name.split(".").pop()!.toLowerCase()] });
        }
      }

      setProg("Checking each row…");
      const [{ data: matrix }, { data: existing }] = await Promise.all([
        supabase.from("price_matrix").select("category, material_type, origin_country, tier, typical_bhd, active"),
        supabase.from("products").select("serial_id, name").in("serial_id", rows.map((r) => r["Serial ID"]).filter(Boolean)),
      ]);
      const taken = new Map((existing ?? []).map((p) => [p.serial_id, p.name]));
      const known = new Set(suppliers.map((s) => s.name.toLowerCase()));
      const seen = new Set<string>();
      const staged = rows.map((raw, row_index) => {
        const { mapped, issues } = mapRow(raw, zip ? zipNames : null, (matrix ?? []) as MatrixRow[]);
        if (taken.has(mapped.serial_id)) issues.push(`Serial ID already used by "${taken.get(mapped.serial_id)}"; publishing updates it`);
        if (seen.has(mapped.serial_id)) issues.push("Serial ID repeated in this CSV");
        seen.add(mapped.serial_id);
        if (mapped.supplier_name && !known.has(mapped.supplier_name.toLowerCase())) issues.push(`Supplier "${mapped.supplier_name}" is not in the supplier list yet`);
        if (!zip && mapped.images.length) issues.push("No image zip uploaded");
        return { catalogue_id: cat.id, row_index, raw, mapped, issues };
      });
      const { error: re } = await supabase.from("ingest_rows").insert(staged);
      if (re) throw re;
      if (picked.length) await supabase.from("catalogue_suppliers").insert(picked.map((supplier_id) => ({ catalogue_id: cat.id, supplier_id })));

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
            <div className="fld full"><span>Suppliers who stock this line</span>
              {suppliers.length ? (
                <div className="chk">{suppliers.map((s) => (
                  <label key={s.id}><input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />{s.name}</label>
                ))}</div>
              ) : <small className="dmeta">No suppliers yet. <Link className="linkb" href="/admin/suppliers">Add suppliers</Link>; you can link them to this catalogue later.</small>}
            </div>
            <label className={`drop full${attached.csv ? " got" : ""}`}><input type="file" name="csv" accept=".csv,text/csv" required onChange={(e) => setAttached((a) => ({ ...a, csv: e.target.files?.[0] }))} /><b>{attached.csv ? `Attached: ${attached.csv.name}` : "Bulk-upload CSV"}</b><span>{attached.csv ? `${size(attached.csv)}. Click to choose a different file.` : "The 25 template columns, one row per product."}</span></label>
            <a className="linkb full" href="/templates/designease-bulk-template.csv" download>Download the blank template</a>
            <label className={`drop full${attached.zip ? " got" : ""}`}><input type="file" name="zip" accept=".zip,application/zip" onChange={(e) => setAttached((a) => ({ ...a, zip: e.target.files?.[0] }))} /><b>{attached.zip ? `Attached: ${attached.zip.name}` : "Product images (zip)"}</b><span>{attached.zip ? `${size(attached.zip)}. Click to choose a different file.` : "Optional. Surface and room images named as in the Image Uploads column."}</span></label>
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
