"use client";

import { useMemo, useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Mapped, PriceStatus } from "@/lib/ingest";
import { isCloseUp } from "@/lib/variants";
import SourceFrame, { type Pic, type Recut } from "./SourceFrame";
import LayoutEdit from "./LayoutEdit";
import "./sourceframe.css";
import { renderLayout, type Layout } from "@/lib/layout";

type Row = { id: string; row_index: number; mapped: Mapped; issues: string[]; status: "pending" | "approved" | "rejected" | "published"; product_id: string | null };
type Cat = { id: string; title: string; brand: string | null; collection: string | null; year: number | null; status: string; row_count: number; manufacturers: { name: string } | null };
type Named = { id: string; name: string };

// a product goes to the marketplace only with a name, a serial and at least one picture of its own
const blocking = (r: Row) => !r.mapped.serial_id || !r.mapped.name || !(r.mapped.images.length || (r.mapped.variants ?? []).some((v) => v.face || v.sample));
// the picture that will lead the card: a colour's own close-up or laid sample, else a close-up named image
const coverOf = (m: Mapped) => (m.variants ?? []).map((v) => v.face ?? v.sample).find(Boolean) ?? m.images.find(isCloseUp) ?? null;
// every picture a row uses, the cover first, labelled for the frame view
function picsOf(m: Mapped): Pic[] {
  const out = new Map<string, string>(), add = (n: string | null | undefined, label: string) => { if (n && !out.has(n)) out.set(n, label); };
  const cover = coverOf(m); add(cover, "Cover");
  (m.variants ?? []).forEach((v) => { const c = /^plain$/i.test(v.style) ? v.colour : `${v.colour} ${v.style}`; add(v.face, c); add(v.sample, `${c} laid`); v.rooms.forEach((r, i) => add(r, `${c} room ${i + 1}`)); });
  m.images.forEach((n, i) => add(n, isCloseUp(n) ? "Close-up" : `Photo ${i + 1}`));
  return [...out].map(([name, label]) => ({ name, label }));
}
// a re-cut picture takes the old one's place wherever the row names it; a colour taken from the photo follows it
function swapPicture(m: Mapped, r: Recut): Mapped {
  const sw = (n: string | null) => (n === r.from ? r.to : n);
  return {
    ...m, images: m.images.map((n) => sw(n)!),
    variants: (m.variants ?? []).map((v) => {
      const lead = v.face === r.from || (!v.face && v.sample === r.from);
      return { ...v, face: sw(v.face), sample: sw(v.sample), rooms: v.rooms.map((n) => sw(n)!), ...(lead && v.hex_source === "photo" ? { hex: r.colours.base } : {}) };
    }),
  };
}

const PRICE_LABEL: Record<PriceStatus, string> = { confirmed: "Confirmed", estimated: "Estimated", tbc: "TBC" };

export default function ReviewCatalogue() {
  const { id } = useParams<{ id: string }>();
  const supabase = createClient();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [framing, setFraming] = useState<{ row: Row; name: string } | null>(null);

  const [data, load, setData] = useLoad(async () => {
    // the database hands back at most 1,000 rows per request, so a large catalogue is read in pages
    const allRows = async () => {
      const out: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("ingest_rows").select("id, row_index, mapped, issues, status, product_id").eq("catalogue_id", id).order("row_index").range(from, from + 999);
        if (error) throw error;
        out.push(...((data ?? []) as Row[]));
        if (!data || data.length < 1000) return { data: out };
      }
    };
    const [c, r, s, l] = await Promise.all([
      supabase.from("catalogues").select("id, title, brand, collection, year, status, row_count, manufacturers(name)").eq("id", id).single(),
      allRows(),
      supabase.from("suppliers").select("id, name").order("name"),
      supabase.from("catalogue_suppliers").select("supplier_id").eq("catalogue_id", id),
    ]);
    return { cat: c.data as unknown as Cat, rows: (r.data ?? []) as Row[], suppliers: (s.data ?? []) as Named[], linked: (l.data ?? []).map((x) => x.supplier_id as string) };
  }, id);
  const cat = data?.cat ?? null, suppliers = data?.suppliers ?? [];
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const linked = data?.linked ?? [];
  const setRows = (f: (rs: Row[]) => Row[]) => setData((d) => (d ? { ...d, rows: f(d.rows) } : d));
  const setLinked = (f: (l: string[]) => string[]) => setData((d) => (d ? { ...d, linked: f(d.linked) } : d));

  const imgUrl = (name: string) => supabase.storage.from("product-images").getPublicUrl(`${id}/${name}`).data.publicUrl;
  const counts = useMemo(() => ({
    pending: rows.filter((r) => r.status === "pending").length, approved: rows.filter((r) => r.status === "approved").length,
    published: rows.filter((r) => r.status === "published").length, rejected: rows.filter((r) => r.status === "rejected").length,
  }), [rows]);

  async function patch(row: Row, change: Partial<Mapped> | null, status?: Row["status"]) {
    const next = { ...row, mapped: change ? { ...row.mapped, ...change } : row.mapped, status: status ?? row.status };
    setRows((rs) => rs.map((r) => (r.id === row.id ? next : r)));
    await supabase.from("ingest_rows").update({ mapped: next.mapped, status: next.status }).eq("id", row.id);
  }

  // the reviewer corrected what one sellable item is: the row, its 3D numbers and (once published) its product follow
  async function setLayout(row: Row, layout: Layout) {
    const render = { ...row.mapped.render, ...renderLayout(layout) };
    const issues = row.issues.filter((i) => !/^Layout/.test(i));
    const next = { ...row, mapped: { ...row.mapped, layout, render }, issues };
    setRows((rs) => rs.map((r) => (r.id === row.id ? next : r)));
    await supabase.from("ingest_rows").update({ mapped: next.mapped, issues }).eq("id", row.id);
    if (row.product_id) await supabase.from("products").update({ layout, render, updated_at: new Date().toISOString() }).eq("id", row.product_id);
  }

  // the frame view re-cut a picture: the row (and, once published, its product) use the new one
  async function recut(row: Row, r: Recut) {
    const mapped = swapPicture(row.mapped, r);
    await patch(row, mapped);
    if (row.product_id) {
      const { data: p } = await supabase.from("products").select("images, variants").eq("id", row.product_id).single();
      if (p) {
        const json = JSON.stringify(p).split(imgUrl(r.from)).join(imgUrl(r.to));
        await supabase.from("products").update(JSON.parse(json)).eq("id", row.product_id);
      }
    }
    setMsg(`New frame saved for ${row.mapped.name || "the product"}${row.product_id ? "; the marketplace shows it too" : ""}.`);
  }

  async function toggleSupplier(sid: string, on: boolean) {
    setLinked((l) => (on ? [...l, sid] : l.filter((x) => x !== sid)));
    if (on) await supabase.from("catalogue_suppliers").insert({ catalogue_id: id, supplier_id: sid });
    else await supabase.from("catalogue_suppliers").delete().eq("catalogue_id", id).eq("supplier_id", sid);
  }

  async function approveClean() {
    const ids = rows.filter((r) => r.status === "pending" && !blocking(r)).map((r) => r.id);
    if (!ids.length) return;
    for (let i = 0; i < ids.length; i += 200) await supabase.from("ingest_rows").update({ status: "approved" }).in("id", ids.slice(i, i + 200));
    setRows((rs) => rs.map((r) => (ids.includes(r.id) ? { ...r, status: "approved" } : r)));
  }

  async function publish() {
    const ready = rows.filter((r) => r.status === "approved");
    if (!ready.length) return;
    setBusy("Publishing…"); setMsg("");
    try {
      const byName = new Map(suppliers.map((s) => [s.name.toLowerCase(), s.id]));
      const now = () => new Date().toISOString();
      // a hundred products per request, so a catalogue of thousands publishes in minutes
      let done = 0;
      for (let b = 0; b < ready.length; b += 100) {
        const batch = ready.slice(b, b + 100);
        const { data: saved, error } = await supabase.from("products").upsert(batch.map((r) => {
          const m = r.mapped;
          const { supplier_name: _s, cover_checked, ...fields } = m; // eslint-disable-line @typescript-eslint/no-unused-vars
          return {
            ...fields, catalogue_id: id, images: m.images.map(imgUrl), is_published: true, updated_at: now(),
            ...(cover_checked ? { cover_checked_at: now(), cover_note: r.issues.find((i) => /cover|close-up/i.test(i)) ?? "cover is the tile" } : {}),
            series: m.name, format: m.size_options[0] ?? null,
            variants: (m.variants ?? []).map((v) => ({ ...v, face: v.face && imgUrl(v.face), sample: v.sample && imgUrl(v.sample), rooms: v.rooms.map(imgUrl) })),
          };
        }), { onConflict: "serial_id" }).select("id, serial_id");
        if (error) throw error;
        const idOf = new Map((saved ?? []).map((p) => [p.serial_id as string, p.id as string]));
        const links = batch.flatMap((r) => {
          const pid = idOf.get(r.mapped.serial_id); if (!pid) return [];
          const sup = new Set(linked);
          const own = r.mapped.supplier_name && byName.get(r.mapped.supplier_name.toLowerCase());
          if (own) sup.add(own);
          const conf = r.mapped.price_status === "confirmed";
          return [...sup].map((supplier_id) => ({ product_id: pid, supplier_id, price: conf ? r.mapped.price : null, price_status: conf ? "confirmed" : "tbc" }));
        });
        if (links.length) await supabase.from("product_suppliers").upsert(links, { onConflict: "product_id,supplier_id", ignoreDuplicates: true });
        // each row records the product it became
        for (let k = 0; k < batch.length; k += 10) {
          await Promise.all(batch.slice(k, k + 10).map((r) => supabase.from("ingest_rows").update({ status: "published", product_id: idOf.get(r.mapped.serial_id) ?? null }).eq("id", r.id)));
        }
        done += batch.length;
        setBusy(`Publishing ${done} of ${ready.length}…`);
      }
      const left = rows.filter((r) => r.status === "pending").length;
      await supabase.from("catalogues").update({ status: left ? "reviewing" : "published" }).eq("id", id);
      setMsg(`${ready.length} product${ready.length > 1 ? "s" : ""} published to the marketplace.`);
      await load();
    } catch (e) {
      setMsg(`Publishing stopped: ${(e as { message?: string })?.message ?? e}`);
    }
    setBusy("");
  }

  async function regroup() {
    if (!confirm("Group this catalogue's colours into products? Each series becomes one product with its colours and styles; the extra colour rows are removed.")) return;
    setBusy("Claude is grouping colours into products…"); setMsg("");
    const r = await fetch(`/api/catalogue/${id}/regroup`, { method: "POST" });
    const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
    setBusy("");
    setMsg(r.ok ? `Grouped ${j.before} rows into ${j.after} products.${j.notes?.length ? " Notes: " + j.notes.join(" ") : ""}` : `Couldn't group: ${j.error}`);
  }

  if (!cat) return <Loader size="inline" />;
  return (
    <>
      <div className="adm-h">
        <div>
          <Link href="/admin/catalogues" className="linkb">All catalogues</Link>
          <h2>{cat.title}</h2>
          <p>{[cat.brand, cat.collection, cat.year, cat.manufacturers?.name].filter(Boolean).join(" · ")} · <span className={`st ${cat.status}`}>{cat.status}</span></p>
        </div>
        <div className="adm-bar">
          <span className="prog">{counts.pending} to review · {counts.approved} approved · {counts.published} published{counts.rejected ? ` · ${counts.rejected} rejected` : ""}</span>
          {counts.published > 0 && <button type="button" className="btn ghostb" onClick={regroup} disabled={!!busy}>Group colours into products</button>}
          <button type="button" className="btn ghostb" onClick={approveClean} disabled={!counts.pending}>Approve all without blockers</button>
          <button type="button" className="btn" onClick={publish} disabled={!counts.approved || !!busy}>{busy || `Publish ${counts.approved || ""} approved`}</button>
        </div>
      </div>
      {msg && <p className="auth-msg" role="status">{msg}</p>}

      <div className="sb-card">
        <div className="sb-h"><h3>Suppliers with this line in stock</h3><Link href="/admin/suppliers" className="linkb">Manage suppliers</Link></div>
        {suppliers.length ? (
          <div className="chk">{suppliers.map((s) => (
            <label key={s.id}><input type="checkbox" checked={linked.includes(s.id)} onChange={(e) => toggleSupplier(s.id, e.target.checked)} />{s.name}</label>
          ))}</div>
        ) : <p className="empty">No suppliers yet.</p>}
        <p className="dmeta" style={{ marginTop: 8 }}>Published products are linked to these suppliers with price TBC until each supplier confirms it.</p>
      </div>

      <div className="sb-card">
        <div className="note" style={{ marginBottom: 12 }}>A price from the catalogue is shown to clients as <b>Estimated</b>. Mark it <b>Confirmed</b> only when a supplier has quoted it; leave it <b>TBC</b> when there is no figure.</div>
        <div className="tblwrap"><table className="ptable">
          <thead><tr><th></th><th>Product</th><th>Material and sizes</th><th>Price (BHD)</th><th>Checks</th><th>Decision</th></tr></thead>
          <tbody>{rows.map((r) => {
            const m = r.mapped, locked = r.status === "published";
            return (
              <tr key={r.id}>
                <td>{(() => { const c = coverOf(m); return c ? <button type="button" className="thumbb" title="See where this picture was cut from" aria-label={`Where the pictures of ${m.name || "this product"} came from`} onClick={() => setFraming({ row: r, name: c })}><img className="thumb" src={imgUrl(c)} alt="" loading="lazy" /></button> : <span className="thumb" title={m.images.length ? "No tile close-up; the marketplace draws one" : "No pictures; can't be published"} style={{ outline: "1px dashed var(--line)" }} />; })()}</td>
                <td><b>{m.name || "Unnamed"}</b><small>{m.serial_id} · {m.brand ?? "No brand"}</small>
                  {(m.variants ?? []).length > 0 && <span className="swrow" title={(m.variants ?? []).map((v) => `${v.colour}${/^plain$/i.test(v.style) ? "" : ` ${v.style}`}`).join(", ")}>
                    {[...new Map((m.variants ?? []).map((v) => [v.colour, v])).values()].map((v) => <span key={v.key} className={`sw${v.face || v.sample ? "" : " approx"}`} style={{ background: v.hex ?? "var(--sunk)" }} />)}
                    <small>{(m.variants ?? []).length} colours and styles</small></span>}
                </td>
                <td><small>{[m.material_type, m.finish.join(", "), m.thickness_mm.length ? `${m.thickness_mm.join(", ")} mm` : null].filter(Boolean).join(" · ")}</small><small>{m.size_options.join(", ")}</small><small>{m.country_of_origin ?? m.origin ?? ""}</small>
                  <LayoutEdit m={m} onChange={(l) => setLayout(r, l)} /></td>
                <td>
                  <div className="adm-bar">
                    <input type="number" step="0.001" min="0" value={m.price ?? ""} disabled={locked} aria-label="Price"
                      onChange={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); patch(r, { price: v, price_status: v == null ? "tbc" : m.price_status === "tbc" ? "estimated" : m.price_status }); }} />
                    <small>/ {m.price_unit}</small>
                  </div>
                  <select value={m.price_status} disabled={locked} aria-label="Price status" style={{ marginTop: 6 }}
                    onChange={(e) => patch(r, { price_status: e.target.value as PriceStatus })}>
                    {(Object.keys(PRICE_LABEL) as PriceStatus[]).map((s) => <option key={s} value={s} disabled={s !== "tbc" && m.price == null}>{PRICE_LABEL[s]}</option>)}
                  </select>
                  {m.price_source === "matrix" && <small>From the origin matrix</small>}
                </td>
                <td>{r.issues.length ? <ul className="iss">{r.issues.map((i) => <li key={i}>{i}</li>)}</ul> : <small>No issues</small>}</td>
                <td>
                  {locked ? <span className="st published">published</span> : (
                    <select value={r.status} aria-label="Decision" onChange={(e) => patch(r, null, e.target.value as Row["status"])}>
                      <option value="pending">To review</option>
                      <option value="approved" disabled={blocking(r)}>Approve</option>
                      <option value="rejected">Reject</option>
                    </select>
                  )}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </div>
      {framing && <SourceFrame catalogueId={id} pics={picsOf(framing.row.mapped)} start={framing.name}
        onClose={() => setFraming(null)} onRecut={(r) => recut(rows.find((x) => x.id === framing.row.id) ?? framing.row, r)} />}
    </>
  );
}
