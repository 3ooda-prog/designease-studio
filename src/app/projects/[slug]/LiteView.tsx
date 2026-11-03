"use client";

import { useEffect, useRef, useState } from "react";
import DocumentsDrop from "@/components/DocumentsDrop";

type Phase = { n: string; d: string };
type Stage = { name: string };
type Doc = { p: number; t: string; ref: string; status?: string; id?: string };
type Props = {
  projectId: string;
  unread: string[];
  readable?: { id: string; title: string }[];
  project: { name: string; place: string | null; landClass: string | null; phase: number; stageNow: number; isSample: boolean; mode: string; note3d: string | null };
  site: Record<string, unknown> | null; stages: Stage[]; phases: Phase[]; docs: Doc[];
};

const LST: Record<string, [string, string]> = { have: ["Received", "ok"], later: ["Client to send", "wait"], missing: ["Needed", "wait"], example: ["Example", "ex"], pending: ["Not yet", "ex"] };

// The page for projects without a traced floor plan: 3D at its current stage (or an honest empty state), phases and documents.
export default function LiteView({ projectId, unread, readable, project: p, site, stages, phases, docs }: Props) {
  const hero = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(p.phase);

  useEffect(() => {
    if (!site || !hero.current || !canvas.current) return;
    let scene: { destroy(): void; env(e: string): void } | null = null, cancelled = false;
    const h = hero.current, c = canvas.current;
    import("@/engine/scene.js").then(({ buildScene, ENVS }) => {
      if (cancelled) return;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let t = 0, ei = 1;
      scene = buildScene(h, c, site, { startStage: p.stageNow || 0, az: -1.7, tick: reduce ? null : (dt: number) => {
        t += dt; if (t > 9) { t = 0; ei = (ei + 1) % 4; h.querySelectorAll<HTMLElement>(".sky").forEach((s) => s.classList.toggle("on", s.dataset.env === ENVS[ei])); scene?.env(ENVS[ei]); }
      } });
    });
    return () => { cancelled = true; scene?.destroy(); };
  }, [site, p.stageNow]);

  const est = (site as { estimated?: boolean; fromArea?: boolean } | null)?.estimated;
  const note = est ? ((site as { fromArea?: boolean }).fromArea ? "Estimated plot from the registered area. Upload the survey certificate and drawings and the 3D becomes exact." : "Estimated plot of a typical size. Add the plot area, survey certificate or drawings and the 3D becomes exact.") : p.note3d ? p.note3d : site ? `Showing the ${(stages[p.stageNow]?.name ?? "current").toLowerCase()} stage.${p.isSample ? " Sample project." : ""}`
    : p.mode === "Land only" ? "The plot is drawn once you confirm the traced survey. The house appears when drawings arrive."
    : "The 3D appears once the survey certificate and drawings are uploaded and confirmed.";
  const fin = p.phase < 3 ? "Finish selections open at design development, once the floor plans are confirmed."
    : site ? "Rooms come from the confirmed floor plans. This project has none traced yet." : "Upload and confirm the floor plans to start choosing finishes room by room.";
  const ds = docs.filter((d) => d.p === view);
  const state = view < p.phase ? "Gate passed" : view === p.phase ? "In progress" : "Ahead";
  const cls = (i: number) => (i < p.phase ? "done" : i === p.phase ? "now" : "next");

  return (
    <>
      <section className={`hero lhero${site ? "" : " empty3d"}`} ref={hero} aria-label="Project view">
        <div className="sky" data-env="dawn"></div><div className="sky on" data-env="noon"></div><div className="sky" data-env="dusk"></div><div className="sky" data-env="night"></div>
        <canvas className="scene" ref={canvas} aria-label={`3D view of ${p.name}`}></canvas>
        <div className="scrim"></div>
        <div className="wrap hero-ui">
          <div className="stage-title"><div className="kicker"><span>Phase {p.phase} of 8, {(phases[p.phase]?.n ?? "").toLowerCase()}</span></div><h1>{p.name}</h1><p>{p.place}. {p.landClass}.</p></div>
          <p className="lnote">{note}</p>
        </div>
      </section>
      <section className="phases" style={{ paddingBottom: 0 }}><div className="wrap"><DocumentsDrop projectId={projectId} phase={p.phase} unread={unread} readable={readable} /></div></section>
      <section className="phases"><div className="wrap">
        <div className="ph-head"><h2>Project phases</h2><p>Documents stay with the phase they belong to.</p></div>
        <ol className="rail">{phases.map((ph, i) => (
          <li key={i}><button type="button" className={`ph ${cls(i)}`} aria-pressed={i === view} onClick={() => setView(i)}><span className="pnum">{i}</span><span>{ph.n}</span></button></li>
        ))}</ol>
        <div className="ppanel">
          <div className="pp-head"><div><span className={`pstate ${cls(view)}`}>{state}</span><h3>{view}. {phases[view]?.n}</h3><p>{phases[view]?.d}</p></div></div>
          <ul className="pp-docs">{ds.length ? ds.map((d, i) => {
            const st = LST[d.status ?? "pending"] ?? LST.pending;
            const body = <><span className="dic" aria-hidden="true">{d.status === "have" ? "PDF" : ""}</span><span className="dtx"><b>{d.t}</b><small>{d.ref}{d.id ? " · Open" : ""}</small></span><span className={`dsrc ${st[1]}`}>{st[0]}</span></>;
            return <li className="doc" key={i}>{d.id
              ? <a className="drow" href={`/api/documents/${d.id}`} target="_blank" rel="noopener" style={{ textDecoration: "none", color: "inherit" }}>{body}</a>
              : <div className="drow">{body}</div>}</li>;
          }) : <li className="dmeta">No documents for this phase.</li>}</ul>
        </div>
        <div className="ppanel lfin"><h3>Finishes</h3><p>{fin}</p></div>
      </div></section>
    </>
  );
}
