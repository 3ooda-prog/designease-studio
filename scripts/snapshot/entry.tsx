// The offline snapshot: one page that shows today's main features with a frozen copy of real data. Built into a
// single HTML file by scripts/snapshot/build.mts. Saving and anything that needs Claude or the database answers
// politely instead, since there is no server behind a file.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ProductCard, ProductDialog, type MarketProduct } from "@/components/ProductView";
import InteriorView from "@/components/InteriorView";
import AreaView from "@/components/AreaView";
import MoodView from "@/app/projects/[slug]/mood/MoodView";
import Villa from "./Villa";
import type { AreaContext } from "@/lib/areaContext";
import "@/app/prototype.css";
import "@/app/globals.css";
import "./snapshot.css";

type Snap = {
  date: string; products: MarketProduct[]; phases: { n: string; d: string }[];
  inkhause: { name: string; plan: never; levels: never; interior: never; area: AreaContext };
  janabiyah: { name: string; client: string; phase: number; area: AreaContext; engine: Record<string, unknown>; markup: { name: string; statusHTML: string; floorsHTML: string } };
};
const S = (window as unknown as { __SNAP: Snap }).__SNAP;

// no server behind a file: saves "succeed" locally, Claude and map reads explain they need the live app
const LIVE = "This needs the live app: it uses Claude or the studio's database.";
const realFetch = window.fetch.bind(window);
window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("/api/")) return realFetch(input, init);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (/\/(mood|rooms|openings)$/.test(url)) return json({ ok: true });
  return json({ ok: false, error: LIVE }, 503);
}) as typeof fetch;

const TABS = [["villa", "Al Janabiyah villa"], ["area", "Area and site"], ["mood", "Mood board"], ["market", "Marketplace"], ["interior", "Interior 3D"]] as const;
type Tab = (typeof TABS)[number][0];

function App() {
  const [tab, setTab] = useState<Tab>("villa");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<{ p: MarketProduct; v?: string } | null>(null);
  const [areaOf, setAreaOf] = useState<"inkhause" | "janabiyah">("janabiyah");
  const shown = useMemo(() => S.products.filter((p) => !q || `${p.name} ${p.brand ?? ""} ${p.material_type ?? ""} ${p.variants.map((v) => v.colour).join(" ")}`.toLowerCase().includes(q.toLowerCase())), [q]);
  const with3D = S.products.filter((p) => p.variants.some((v) => v.face)).length;

  return (
    <div>
      <header className="bar snap-bar">
        <div className="wrap">
          <div className="brand"><div className="word">Design<span>Ease</span></div><div className="sep" aria-hidden="true" /><div className="studio"><b>Studio</b>Snapshot of {S.date}</div></div>
          <nav className="seg" aria-label="Sections">{TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>
        </div>
      </header>
      {tab === "villa" && (
        <>
          <Villa engine={S.janabiyah.engine} markup={S.janabiyah.markup} />
          <div className="wrap snap-note"><p>The live project: the build in 3D by stage (drag to turn it, pick a stage), phases with their documents, and finishes room by room. The finishes already chosen come from the interior design pack Claude read. Choices made here show at once but aren&apos;t saved in this snapshot.</p></div>
        </>
      )}
      {tab === "market" && (
        <main className="wrap" style={{ paddingBlock: "28px 64px" }}>
          <h1 style={{ fontSize: 34 }}>Marketplace</h1>
          <p className="snap-lead">{S.products.length} published products, as read from supplier catalogues. Open one to see the tile in 3D at its true size, thickness and finish ({with3D} have close-up photos for their face). Show it turning or on a floor, wall, ceiling or worktop, under daylight, warm, cool or evening light.</p>
          <label className="fld" style={{ maxWidth: 360, marginBottom: 18 }}><span>Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, colour, brand" /></label>
          <div className="mk-grid">{shown.map((p) => <ProductCard key={p.id} p={p} onOpen={(pp, v) => setOpen({ p: pp, v })} />)}</div>
          <ProductDialog p={open?.p ?? null} initial={open?.v} onClose={() => setOpen(null)} />
        </main>
      )}
      {tab === "interior" && (
        <>
          <InteriorView name={S.inkhause.name} plan={S.inkhause.plan} levels={S.inkhause.levels} setup={S.inkhause.interior} editable />
          <div className="wrap snap-note"><p>Inkhause, traced from its interior drawings: ground floor and mezzanine, open zones and walled rooms, the mezzanine slab with railings over the void, the spiral stair and the shopfront. Try <b>Rooms</b> and <b>Doors and shopfront</b>: changes show here but aren&apos;t saved in this snapshot.</p></div>
        </>
      )}
      {tab === "area" && (
        <>
          <div className="viewbar"><div className="wrap">
            <div className="seg" role="group" aria-label="Project">
              <button type="button" aria-pressed={areaOf === "janabiyah"} onClick={() => setAreaOf("janabiyah")}>Al Janabiyah villa</button>
              <button type="button" aria-pressed={areaOf === "inkhause"} onClick={() => setAreaOf("inkhause")}>Inkhause, Adliya</button>
            </div>
            <span>The block around the project from public map data, with the sun by month and hour, and the site analysis.</span>
          </div></div>
          <AreaView key={areaOf} projectId="snapshot" name={S[areaOf].name} scope={areaOf === "inkhause" ? "interior" : "build"} mapsUrl={null} initial={S[areaOf].area} />
          <div className="wrap snap-note"><p>In the live app the Janabiyah view also draws the neighbouring houses from the studio&apos;s imported building outlines; this snapshot shows only what the public map holds.</p></div>
        </>
      )}
      {tab === "mood" && (
        <div id="v-mood">
          <MoodView projectId="snapshot" project={{ name: S.janabiyah.name, client: S.janabiyah.client, phase: S.janabiyah.phase }} phases={S.phases} versions={[]} products={S.products} />
          <div className="wrap snap-note"><p>The full guided brief from the prototype. Answers and versions stay on this page; bringing in Pinterest pictures and Claude&apos;s reading of them need the live app.</p></div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
