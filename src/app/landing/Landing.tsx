import Link from "next/link";
import { connection } from "next/server";
import ThemeToggle from "@/components/ThemeToggle";
import type { MarketProduct } from "@/components/ProductView";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_FIELDS } from "@/lib/products";
import type { Phase } from "@/lib/data";
import LandingHero from "./LandingHero";
import MarketPreview from "./MarketPreview";
import EnquiryForm from "./EnquiryForm";
import "./landing.css";

const SHOWN = 8;

// A spread across categories, photographed products first, so the preview isn't eight of one tile.
function pick(rows: MarketProduct[]) {
  const ranked = [...rows].sort((a, b) => Number((b.images?.length ?? 0) > 0) - Number((a.images?.length ?? 0) > 0));
  const byCat = new Map<string, MarketProduct[]>();
  ranked.forEach((p) => byCat.set(p.category, [...(byCat.get(p.category) ?? []), p]));
  const out: MarketProduct[] = [], lists = [...byCat.values()];
  for (let i = 0; out.length < SHOWN && lists.some((l) => l[i]); i++) lists.forEach((l) => { if (l[i] && out.length < SHOWN) out.push(l[i]); });
  return out;
}

const PATHS = [
  {
    id: "homeowner", k: "For homeowners", h: "One plan for the whole build",
    points: ["Your villa in 3D, from the bare plot to the keys", "Finishes picked on the plan from real supplier catalogues", "Title deed checked against the land registry, zoning worked out for your parcel", "Each milestone paid only after its inspection is signed off"],
    cta: "Book a consultation",
  },
  {
    id: "studio", k: "For design studios", h: "Run every client project in one place",
    points: ["Plot documents read and filed for you", "Mood boards, zoning, rooms and finishes on one project page", "Clients see the 3D only after your designer has reviewed it", "Materials ordered through the marketplace, priced as they are"],
    cta: "Set up your studio",
  },
  {
    id: "supplier", k: "For suppliers", h: "Put your catalogue in front of studios",
    points: ["Send your PDF catalogues; we turn them into product listings", "Tiles and stone shown true to size on the studio's plans", "Prices marked confirmed, estimated or to be confirmed", "Stock and lead times kept with each product"],
    cta: "List your products",
  },
] as const;

export default async function Landing() {
  await connection(); // per request: the footer year and the live product count
  const supabase = await createClient();
  const [{ data: cfg }, { data: rows }, { count }] = await Promise.all([
    supabase.from("app_config").select("key, value").in("key", ["phases", "stages"]),
    supabase.from("products").select(PRODUCT_FIELDS).eq("is_published", true).neq("category", "paint").order("updated_at", { ascending: false }).limit(300),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("is_published", true).neq("category", "paint"),
  ]);
  const config = Object.fromEntries((cfg ?? []).map((r) => [r.key, r.value]));
  const phases = (config.phases ?? []) as Phase[];
  const stages = (config.stages ?? []) as { name: string; desc: string; gate: string }[];
  const products = pick((rows ?? []) as unknown as MarketProduct[]);

  return (
    <div className="lp">
      <header className="bar lp-bar">
        <div className="wrap">
          <Link href="/" className="lp-logo" aria-label="DesignEase home">
            <img src="/brand/horizontal-black.svg" alt="DesignEase" className="on-light" />
            <img src="/brand/horizontal-white.svg" alt="" aria-hidden="true" className="on-dark" />
          </Link>
          <nav className="lp-nav" aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#who">Who it&apos;s for</a>
            <a href="#market">Marketplace</a>
          </nav>
          <div className="proj">
            <ThemeToggle />
            <Link href="/login" className="linkb">Sign in</Link>
            <a href="#enquire" className="btn sm">Book a consultation</a>
          </div>
        </div>
      </header>

      <main>
        <LandingHero stages={stages} />

        <section className="lp-sec" id="who" aria-labelledby="who-h">
          <div className="wrap">
            <div className="lp-head">
              <div className="lp-k">Who it&apos;s for</div>
              <h2 id="who-h">The owner, the studio and the supplier, on the same plan.</h2>
            </div>
            <div className="lp-paths">
              {PATHS.map((p) => (
                <article key={p.id} className={`lp-path lp-${p.id}`}>
                  <div className="lp-k">{p.k}</div>
                  <h3>{p.h}</h3>
                  <ul>{p.points.map((t) => <li key={t}>{t}</li>)}</ul>
                  <a className="linkb" href={`#enquire-${p.id}`}>{p.cta}</a>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-sec lp-how" id="how" aria-labelledby="how-h">
          <div className="wrap">
            <div className="lp-head">
              <div className="lp-k">How it works</div>
              <h2 id="how-h">{phases.length ? `${phases.length} phases, each with a clear gate.` : "Clear phases, each with a gate."}</h2>
              <p>Nothing moves on until the documents, approvals or inspections it depends on are in. You always know what&apos;s done, what&apos;s next and what&apos;s waiting on you.</p>
            </div>
            <ol className="lp-phases">
              {phases.map((p, i) => (
                <li key={p.n}><span className="lp-n">{String(i + 1).padStart(2, "0")}</span><b>{p.n}</b><p>{p.d}</p></li>
              ))}
            </ol>
          </div>
        </section>

        {products.length > 0 && (
          <section className="lp-sec" id="market" aria-labelledby="mk-h">
            <div className="wrap">
              <div className="lp-head lp-head-row">
                <div>
                  <div className="lp-k">Marketplace</div>
                  <h2 id="mk-h">Finishes from real catalogues, priced honestly.</h2>
                  <p>{count ? `${count.toLocaleString("en-US")} tiles, stone and finishes` : "Tiles, stone and finishes"} from suppliers, each price labelled confirmed, estimated or to be confirmed. Open one to see it in 3D.</p>
                </div>
                <Link className="btn ghostb" href="/login?next=/marketplace">Browse the marketplace</Link>
              </div>
              <MarketPreview products={products} />
            </div>
          </section>
        )}

        <EnquiryForm />
      </main>

      <footer className="lp-foot">
        <div className="wrap">
          <img src="/brand/logomark-black.svg" alt="" className="on-light" width={28} height={28} />
          <img src="/brand/logomark-white.svg" alt="" className="on-dark" width={28} height={28} />
          <span>© {new Date().getFullYear()} DesignEase. Homes in Bahrain, designed and built in the open.</span>
          <Link href="/login" className="linkb">Sign in</Link>
        </div>
      </footer>
    </div>
  );
}
