"use client";

import { useMemo, useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";
import type { PriceStatus } from "@/lib/ingest";
import { PRODUCT_FIELDS } from "@/lib/products";
import { colours, isCloseUp, primaryImage } from "@/lib/variants";
import { ProductDialog, type MarketProduct } from "@/components/ProductView";

type P = MarketProduct & { is_published: boolean; catalogues: { title: string } | null };

export default function ProductsPage() {
  const supabase = createClient();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [ps, setPs] = useState("all");
  const [open, setOpen] = useState<P | null>(null);

  const [items, , setItems] = useLoad(async () => {
    const { data } = await supabase.from("products").select(`${PRODUCT_FIELDS}, catalogues(title)`).order("serial_id");
    return (data ?? []) as unknown as P[];
  });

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
        </div>
        {items === null ? <Loader size="inline" /> : (
          <div className="tblwrap"><table className="ptable">
            <thead><tr><th></th><th>Product</th><th>Origin</th><th>Price (BHD)</th><th>Status</th><th>Marketplace</th></tr></thead>
            <tbody>{shown.map((p) => (
              <tr key={p.id}>
                <td>{(() => { const v0 = colours(p.variants)[0], img = primaryImage(v0, p.images.filter(isCloseUp)); return img && (v0?.face || v0?.sample || isCloseUp(img)) ? <img className="thumb" src={img} alt="" loading="lazy" /> : <span className="thumb" title="No close-up photo yet; the marketplace shows a drawn one" style={{ background: p.render?.base ?? p.render?.hex, outline: "1px dashed var(--line)" }} />; })()}</td>
                <td>
                  <button type="button" className="linkb" style={{ fontWeight: 600, textAlign: "left" }} onClick={() => setOpen(p)}>{p.name}</button>
                  <small>{p.serial_id} · {[p.material_type, p.brand, p.catalogues?.title].filter(Boolean).join(" · ") || p.category}</small>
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
