import { Suspense } from "react";
import Link from "next/link";
import Loader from "@/components/Loader";
import TopBar from "@/components/TopBar";
import { createClient } from "@/lib/supabase/server";
import type { MarketProduct } from "@/components/ProductView";
import { PRODUCT_FIELDS } from "@/lib/products";
import { allRows } from "@/lib/allRows";
import MarketGrid from "./MarketGrid";

export default function Page() {
  return <Suspense fallback={<Loader label="Opening the marketplace" />}><Market /></Suspense>;
}

async function Market() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [products, { data: profile }] = await Promise.all([
    allRows((a, b) => supabase.from("products").select(PRODUCT_FIELDS).eq("is_published", true).neq("category", "paint").order("name").order("serial_id").range(a, b)),
    supabase.from("profiles").select("studios(name)").eq("id", user!.id).maybeSingle(),
  ]);
  const studio = (profile?.studios as unknown as { name: string } | null)?.name ?? "DesignEase";
  return (
    <div>
      <TopBar studio={studio} email={user?.email}><Link href="/" className="linkb">All projects</Link></TopBar>
      <main className="wrap" style={{ paddingBlock: "32px 70px" }}>
        <div style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 34 }}>Marketplace</h1>
          <p style={{ color: "var(--ink-2)", marginTop: 6 }}>Tiles, stone and finishes from verified suppliers. Pick a colour on a card to see it; open a product for every detail.</p>
        </div>
        <MarketGrid products={products as unknown as MarketProduct[]} />
      </main>
    </div>
  );
}
