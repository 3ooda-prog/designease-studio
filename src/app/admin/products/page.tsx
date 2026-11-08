"use client";

import { useMemo, useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";
import type { PriceStatus } from "@/lib/ingest";
import { PRODUCT_FIELDS } from "@/lib/products";
import { colours, isCloseUp, primaryImage } from "@/lib/variants";
import { ProductDialog, type MarketProduct } from "@/components/ProductView";
import { allRows } from "@/lib/allRows";
import { fixCovers, type CoverChange } from "@/lib/fixCovers";
import { patchIsEmpty, tidyProduct, type TidyPatch } from "@/lib/productTidy";

type P = MarketProduct & { is_published: boolean; cover_checked_at: string | null; cover_note: string | null; catalogues: { title: string } | null; catalogue_id: string | null; colour_family: string | null; anti_slip: boolean };

export default function ProductsPage() {
  const supabase = createClient();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [ps, setPs] = useState("all");
  const [open, setOpen] = useState<P | null>(null);

  const [items, load, setItems] = useLoad(async () =>
    (await allRows((a, b) => supabase.from("products").select(`${PRODUCT_FIELDS}, cover_checked_at, cover_note, catalogue_id, colour_family, anti_slip, catalogues(title)`).order("serial_id").range(a, b))) as unknown as P[]);
  const [coverMsg, setCoverMsg] = useState("");
  const [changes, setChanges] = useState<CoverChange[] | null>(null);

  // Claude checks the covers of published products that haven't been checked yet (or all of them on request)
  const [pending, setPending] = useState<P[] | null>(null);
  const toCheck = (all: boolean) => (items ?? []).filter((p) => p.is_published && (all || !p.cover_checked_at) && (p.images.length || p.variants.some((v) => v.face || v.sample)));
  function ask(all: boolean) {
    const list = toCheck(all);
    setCoverMsg(list.length ? "" : "Every published product's cover has been checked.");
    setPending(list.length ? list : null);
  }
  async function checkAll(list: P[]) {
    setPending(null); setChanges(null);
    try {
      const r = await fixCovers(supabase, list, setCoverMsg);
      setChanges(r.changes);
      setCoverMsg(`Checked ${r.checked} product${r.checked === 1 ? "" : "s"}; ${r.changes.length} changed.${r.failed ? ` ${r.failed} pictures couldn't be checked (${r.lastError}); run it again later.` : ""}`);
      load();
    } catch (e) { setCoverMsg(`The cover check stopped: ${e instanceof Error ? e.message : e}`); }
  }

  // Tidies colour data a catalogue import got wrong (see productTidy): the colour family, a colour named after a
  // finish, a blank finish the name states, and trims drawn as diagrams taking their tile's surface. Shown first,
  // saved on request; siblings are looked up within each product's own catalogue.
  const [tidy, setTidy] = useState<{ p: P; t: TidyPatch }[] | null>(null);
  function planTidy() {
    const list = items ?? [], byCat = new Map<string, P[]>();
    list.forEach((p) => { const k = p.catalogue_id ?? ""; byCat.set(k, [...(byCat.get(k) ?? []), p]); });
    const out = list.map((p) => ({ p, t: tidyProduct({ ...p, colour_family: p.colour_family }, byCat.get(p.catalogue_id ?? "") ?? []) })).filter((x) => !patchIsEmpty(x.t));
    setCoverMsg(out.length ? "" : "Colours, finishes and families all look right.");
    setTidy(out.length ? out : null);
  }
  async function saveTidy(list: { p: P; t: TidyPatch }[]) {
    setTidy(null);
    let done = 0, failed = 0;
    for (let i = 0; i < list.length; i += 20) {
      await Promise.all(list.slice(i, i + 20).map(async ({ p, t }) => {
        const { notes, ...patch } = t; void notes;
        const { error } = await supabase.from("products").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
        if (error) failed++; else done++;
      }));
      setCoverMsg(`Saving: ${done + failed} of ${list.length}…`);
    }
    setCoverMsg(`Tidied ${done} product${done === 1 ? "" : "s"}.${failed ? ` ${failed} couldn't be saved; run it again.` : ""}`);
    load();
  }

  const shown = useMemo(() => (items ?? []).filter((p) =>
    (cat === "all" || p.category === cat) && (ps === "all" || p.price_status === ps) &&
    (!q || `${p.serial_id} ${p.name} ${p.brand ?? ""} ${p.material_type ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [items, q, cat, ps]);

  async function save(p: P, change: Partial<P>) {
    setItems((list) => list!.map((x) => (x.id === p.id ? { ...x, ...change } : x)));
    await supabase.from("products").update({ ...change, updated_at: new Date().toISOString() }).eq("id", p.id);
  }

  return (
    <>
      <div className="adm-h"><div><h2>Products</h2><p>Everything in the marketplace. Change a price or its status here; unpublishing hides a product from clients without deleting it.</p></div></div>
      <div className="sb-card">
        <div className="adm-bar" style={{ marginBottom: 12 }}>
          <label className="fld" style={{ minWidth: 220 }}><span>Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, code, brand" /></label>
          <label className="fld"><span>Category</span><select value={cat} onChange={(e) => setCat(e.target.value)}>
            {["all", "tile", "stone", "timber", "cladding", "paint", "sanitary", "other"].map((c) => <option key={c} value={c}>{c === "all" ? "All" : c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
          <label className="fld"><span>Price</span><select value={ps} onChange={(e) => setPs(e.target.value)}>
            <option value="all">All</option><option value="confirmed">Confirmed</option><option value="estimated">Estimated</option><option value="tbc">TBC</option></select></label>
          <span className="prog">{shown.length} of {items?.length ?? 0}</span>
          <button type="button" className="btn sm ghostb" onClick={() => ask(false)} disabled={!items}>Check covers</button>
          <button type="button" className="linkb" onClick={() => ask(true)} disabled={!items}>Re-check all</button>
          <button type="button" className="btn sm ghostb" onClick={planTidy} disabled={!items}>Tidy colours</button>
        </div>
        {tidy && (
          <div className="note" style={{ marginBottom: 12 }}>
            <div className="adm-bar">
              <span>{tidy.length} product{tidy.length > 1 ? "s" : ""} to tidy: colour families read from hue and the colour&rsquo;s name, colours named after a finish renamed, finishes taken from names, and trims drawn as diagrams given their tile&rsquo;s surface.</span>
              <button type="button" className="btn sm" onClick={() => saveTidy(tidy)}>Save all</button>
              <button type="button" className="linkb" onClick={() => setTidy(null)}>Cancel</button>
            </div>
            <ul className="iss" style={{ color: "var(--ink-2)", maxHeight: 260, overflow: "auto", marginTop: 8 }}>{tidy.slice(0, 300).map(({ p, t }) => <li key={p.id}><b>{p.serial_id} {p.name}</b>: {t.notes.join("; ")}</li>)}</ul>
            {tidy.length > 300 && <small>and {tidy.length - 300} more</small>}
          </div>
        )}
        {pending && (
          <div className="note adm-bar" style={{ marginBottom: 12 }}>
            <span>Claude will check the covers of {pending.length} published product{pending.length > 1 ? "s" : ""}: staged shots are cropped to the tile, and scenes stop leading the card.</span>
            <button type="button" className="btn sm" onClick={() => checkAll(pending)}>Start</button>
            <button type="button" className="linkb" onClick={() => setPending(null)}>Cancel</button>
          </div>
        )}
        {coverMsg && <p className="auth-msg" role="status">{coverMsg}</p>}
        {changes && changes.length > 0 && <ul className="iss" style={{ color: "var(--ink-2)", marginBottom: 12 }}>{changes.map((c) => <li key={c.serial_id}><b>{c.serial_id} {c.name}</b>: {c.note}</li>)}</ul>}
        {items === null ? <Loader size="inline" /> : (
          <div className="tblwrap"><table className="ptable">
            <thead><tr><th></th><th>Product</th><th>Origin</th><th>Price (BHD)</th><th>Status</th><th>Marketplace</th></tr></thead>
            <tbody>{shown.map((p) => (
              <tr key={p.id}>
                <td>{(() => { const v0 = colours(p.variants)[0], img = primaryImage(v0, p.images.filter(isCloseUp)); return img && (v0?.face || v0?.sample || isCloseUp(img)) ? <img className="thumb" src={img} alt="" loading="lazy" /> : <span className="thumb" title="No close-up photo yet; the marketplace shows a drawn one" style={{ background: p.render?.base ?? p.render?.hex, outline: "1px dashed var(--line)" }} />; })()}</td>
                <td>
                  <button type="button" className="linkb" style={{ fontWeight: 600, textAlign: "left" }} onClick={() => setOpen(p)}>{p.name}</button>
                  <small>{p.serial_id} · {[p.material_type, p.brand, p.catalogues?.title].filter(Boolean).join(" · ") || p.category}</small>
                  {p.cover_note && <small style={{ display: "block" }} title={p.cover_checked_at ? `Checked ${new Date(p.cover_checked_at).toLocaleDateString()}` : undefined}>Cover: {p.cover_note}</small>}
                  {p.variants.length > 0 && <span className="swrow">{colours(p.variants).slice(0, 10).map((v) => <span key={v.key} title={v.colour} className={`sw${v.face || v.sample ? "" : " approx"}`} style={{ background: v.hex ?? "var(--sunk)" }} />)}<small>{p.variants.length} colours and styles</small></span>}
                </td>
                <td>{p.country_of_origin ?? p.origin}</td>
                <td><div className="adm-bar"><input type="number" step="0.001" min="0" defaultValue={p.price ?? ""} aria-label={`Price for ${p.name}`}
                  onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== p.price) save(p, { price: v, ...(v == null ? { price_status: "tbc" as PriceStatus } : {}) }); }} /><small>/ {p.price_unit}</small></div></td>
                <td><select value={p.price_status} aria-label="Price status" onChange={(e) => save(p, { price_status: e.target.value as PriceStatus })}>
                  <option value="confirmed" disabled={p.price == null}>Confirmed</option><option value="estimated" disabled={p.price == null}>Estimated</option><option value="tbc">TBC</option></select></td>
                <td><label className="chk"><span><input type="checkbox" checked={p.is_published} onChange={(e) => save(p, { is_published: e.target.checked })} /> Published</span></label></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <ProductDialog p={open} onClose={() => setOpen(null)} />
    </>
  );
}
