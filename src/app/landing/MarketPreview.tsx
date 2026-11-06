"use client";

import { useState } from "react";
import { ProductCard, ProductDialog, type MarketProduct } from "@/components/ProductView";

export default function MarketPreview({ products }: { products: MarketProduct[] }) {
  const [open, setOpen] = useState<{ p: MarketProduct; v?: string } | null>(null);
  return (
    <>
      <div className="mk-grid lp-mk">{products.map((p) => <ProductCard key={p.id} p={p} onOpen={(pp, v) => setOpen({ p: pp, v })} />)}</div>
      <ProductDialog p={open?.p ?? null} initial={open?.v} onClose={() => setOpen(null)} />
    </>
  );
}
