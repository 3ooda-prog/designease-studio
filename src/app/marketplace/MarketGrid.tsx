"use client";

import { useMemo, useState } from "react";
import { ProductCard, ProductDialog, type MarketProduct } from "@/components/ProductView";

const PAGE = 60;
const CATS = [["all", "All"], ["tile", "Tiles"], ["stone", "Stone"], ["timber", "Timber"], ["cladding", "Cladding"], ["sanitary", "Sanitary"]] as const;

export default function MarketGrid({ products }: { products: MarketProduct[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [open, setOpen] = useState<{ p: MarketProduct; v?: string } | null>(null);
  // thousands of products: cards are drawn a page at a time; search and the category filter cover them all
  const [limit, setLimit] = useState(PAGE);
  const shown = useMemo(() => products.filter((p) => (cat === "all" || p.category === cat) &&
    (!q || `${p.name} ${p.brand ?? ""} ${p.material_type ?? ""} ${p.variants.map((v) => v.colour).join(" ")}`.toLowerCase().includes(q.toLowerCase()))), [products, q, cat]);

  return (
    <>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 18 }}>
        <label className="fld" style={{ minWidth: 240, flex: "1 1 240px", maxWidth: 360 }}><span>Search</span><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Name, colour, brand" /></label>
        <div className="seg" role="group" aria-label="Category">
          {CATS.map(([k, l]) => <button key={k} type="button" aria-pressed={cat === k} onClick={() => { setCat(k); setLimit(PAGE); }}>{l}</button>)}
        </div>
        <span style={{ fontSize: 13, color: "var(--ink-3)" }}>{shown.length} products</span>
      </div>
      {shown.length ? (
        <>
          <div className="mk-grid">{shown.slice(0, limit).map((p) => <ProductCard key={p.id} p={p} onOpen={(pp, v) => setOpen({ p: pp, v })} />)}</div>
          {shown.length > limit && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 22 }}>
              <button type="button" className="btn ghostb" onClick={() => setLimit((n) => n + PAGE)}>Show more ({(shown.length - limit).toLocaleString("en-US")} left)</button>
            </div>
          )}
        </>
      ) : <p className="empty">No products match.</p>}
      <ProductDialog p={open?.p ?? null} initial={open?.v} onClose={() => setOpen(null)} />
    </>
  );
}
