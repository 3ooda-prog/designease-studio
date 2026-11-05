"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { moodMarkup } from "@/engine/moodMarkup";
import { ProductCard, ProductDialog, type MarketProduct } from "@/components/ProductView";
import { closeUpOf, matchesMaterial, MOOD_MATERIAL_NAMES } from "@/lib/moodMaterials";
import { drawFace } from "@/lib/tileFace";

type Version = { v: number; a: { mats: Record<string, number>; palette: string[] } };
type Props = { projectId: string; project: { name: string; client: string; phase: number; slug: string; interior: boolean }; phases: { n: string; d: string }[]; versions: unknown[]; products: MarketProduct[] };

// The prototype's mood board (a guided brief with the client that becomes the board and the room programme), mounted
// once and driven by the ported code. Versions are saved to the project; below the board, the marketplace products
// that answer the materials and palette the client chose.
export default function MoodView({ projectId, project, phases, versions, products }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ({ __html: moodMarkup }), []);
  const [latest, setLatest] = useState<Version | null>(() => (versions.at(-1) as Version | undefined) ?? null);
  const [open, setOpen] = useState<{ p: MarketProduct; v?: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted: { destroy(): void } | null = null, cancelled = false;
    const post = async (url: string, body: unknown) => {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
      if (!r.ok) throw new Error(j.error ?? `Server error ${r.status}`);
      return j;
    };
    // a real photo for each material swatch when the marketplace has one, else a drawn close-up
    const photoFor: Record<string, string> = {};
    for (const id of Object.keys(MOOD_MATERIAL_NAMES)) {
      const p = products.find((x) => matchesMaterial(x, id) && closeUpOf(x));
      if (p) photoFor[id] = closeUpOf(p)!;
    }
    const DRAWN: Record<string, [string, string]> = { marble: ["marble", "#ECEBE6"], travertine: ["plain", "#D9C9AE"], oak: ["wood", "#C9A57A"], walnut: ["wood", "#6E4B33"], zellige: ["zellige", "#E7E1D4"], terrazzo: ["terrazzo", "#E8E2D8"], micro: ["micro", "#BDB7AD"], terracotta: ["plain", "#B5694A"] };
    const hooks = {
      save: (list: Version[]) => post(`/api/projects/${projectId}/mood`, { versions: list }).then(() => setError("")).catch((e) => setError(`The board wasn't saved: ${e.message}`)),
      claude: (prompt: string) => post("/api/mood/brief", { prompt }) as Promise<{ text: string }>,
      matImage: (id: string) => photoFor[id] ?? (DRAWN[id] ? drawFace({ kind: DRAWN[id][0], tw: 0.6, th: 0.6, vein: 2 }, DRAWN[id][1], id, 320) : null),
      importPins: (text: string, max: number) => post("/api/mood/pins", { text, max }),
      readInspiration: (photos: string[], options: unknown) => post("/api/mood/inspire", { photos, options }),
      onVersion: (v: Version) => setLatest(v),
    };
    import("@/engine/mood.js").then(({ mountMood }) => {
      if (!cancelled && host.current) mounted = mountMood({ key: projectId, project, phases, versions }, hooks);
    });
    return () => { cancelled = true; mounted?.destroy(); };
    // mounted once: the board keeps its own state while the brief is filled in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // what the board points to in the marketplace: the materials the client loved, then colours close to the palette
  const matches = useMemo(() => {
    if (!latest) return [];
    const loved = Object.entries(latest.a.mats ?? {}).filter(([, s]) => s > 0).map(([id]) => id);
    const hex = (h?: string | null) => (h && /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null);
    const pal = (latest.a.palette ?? []).map(hex).filter((c): c is number[] => !!c);
    const near = (p: MarketProduct) => {
      const cols = [p.render?.base, p.render?.hex, ...p.variants.map((v) => v.hex)].map(hex).filter((c): c is number[] => !!c);
      return cols.length && pal.length ? Math.min(...cols.flatMap((c) => pal.map((q) => Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2])))) : 999;
    };
    const byMat = products.filter((p) => loved.some((id) => matchesMaterial(p as never, id)));
    const byColour = products.filter((p) => !byMat.includes(p) && near(p) < 28).sort((a, b) => near(a) - near(b));
    return [...byMat, ...byColour].slice(0, 8);
  }, [latest, products]);

  return (
    <>
      <div ref={host} dangerouslySetInnerHTML={html} />
      {error && <div className="wrap"><p className="ferr" role="alert">{error}</p></div>}
      {matches.length > 0 && (
        <section className="wrap" style={{ paddingBottom: 64 }} aria-labelledby="mb-market">
          <h3 id="mb-market" style={{ fontSize: 24, marginBottom: 6 }}>From the marketplace</h3>
          <p style={{ color: "var(--ink-2)", fontSize: 14, marginBottom: 16 }}>Products that answer this board: the materials the client loved first, then finishes close to the palette.</p>
          <div className="mk-grid">{matches.map((p) => <ProductCard key={p.id} p={p} onOpen={(pp, v) => setOpen({ p: pp, v })} />)}</div>
          <ProductDialog p={open?.p ?? null} initial={open?.v} onClose={() => setOpen(null)} />
        </section>
      )}
      {/* the next step in the discovery meeting: from the board to blocks on the plot, before the first 2Ds */}
      <section className="wrap" style={{ paddingBottom: 64 }} aria-labelledby="mb-next">
        <div className="mb-next">
          <div>
            <h3 id="mb-next">Next: {project.interior ? "zone the space" : "zone the plot"} with the client</h3>
            <p>{project.interior ? "Lay out zones, rooms and counters in the unit, with a person for scale, so the brief fits the space before the first 2Ds." : "Place the house, majlis, pool and garden on the plot, checked against its zoning class and setbacks. It becomes the starting point for the first 2Ds."}</p>
          </div>
          <Link href={`/projects/${project.slug}/zoning`} className="btn">Open zoning</Link>
        </div>
      </section>
    </>
  );
}
