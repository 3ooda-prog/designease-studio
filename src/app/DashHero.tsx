"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type Card = { id: string; slug: string; name: string; place: string | null; phase: number; is_sample: boolean; site: Record<string, unknown> | null };
type Props = { cards: Card[]; phaseNames: string[]; stageNames: string[]; kicker: string; title: string; lead: string };

// Studio hero: each drawn project builds from land to keys in turn, as in the prototype dashboard.
export default function DashHero({ cards, phaseNames, stageNames, kicker, title, lead }: Props) {
  const hero = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null);
  const drawn = cards.filter((c) => Array.isArray((c.site as { floors?: unknown[] })?.floors) && ((c.site as { floors: unknown[] }).floors.length > 0));
  const [idx, setIdx] = useState(0);
  const [stage, setStage] = useState(0);
  const current = drawn[idx % Math.max(1, drawn.length)];

  useEffect(() => {
    if (!current || !hero.current || !host.current) return;
    const h = hero.current, slot = host.current;
    const canvas = document.createElement("canvas");
    canvas.className = "scene";
    canvas.setAttribute("aria-label", "3D views of the studio projects, building from land to keys");
    slot.replaceChildren(canvas);
    let scene: { destroy(): void; env(e: string): void; stage(s: number): void } | null = null, cancelled = false;
    import("@/engine/scene.js").then(({ buildScene, ENVS }) => {
      if (cancelled) return;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let s = reduce ? 5 : 0, t = 0, hold = 0, envT = 0, envI = 1;
      const setEnv = (e: string) => { h.querySelectorAll<HTMLElement>(".sky").forEach((k) => k.classList.toggle("on", k.dataset.env === e)); scene?.env(e); };
      setStage(s);
      scene = buildScene(h, canvas, current.site, { startStage: s, az: -1.7, tick: reduce ? null : (dt: number) => {
        t += dt; envT += dt;
        if (envT > 7) { envT = 0; envI = (envI + 1) % 4; setEnv(ENVS[envI]); }
        if (s < 5) { if (t > 3.4) { t = 0; s++; scene?.stage(s); setStage(s); } }
        else { hold += dt; if (hold > 6 && drawn.length > 1) { hold = -1e9; setIdx((i) => (i + 1) % drawn.length); } }
      } });
      scene?.env(ENVS[envI]);
    });
    return () => { cancelled = true; scene?.destroy(); };
    // a new scene only when the shown project changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  return (
    <section className="hero dhero" ref={hero} aria-label="Studio projects">
      <div className="sky" data-env="dawn"></div>
      <div className="sky on" data-env="noon"></div>
      <div className="sky" data-env="dusk"></div>
      <div className="sky" data-env="night"></div>
      <div ref={host} style={{ display: "contents" }}></div>
      <div className="nogl">The 3D view needs WebGL, which this browser has turned off.</div>
      <div className="scrim"></div>
      <div className="wrap hero-ui">
        <div className="hero-top">
          <div className="stage-title">
            <div className="kicker">{kicker}</div>
            <h1>{title}</h1>
            <p>{lead}</p>
          </div>
          {current && (
            <div className="dstage" aria-live="polite"><span>Showing</span><b>{stageNames[stage]}</b>
              <span className="ddots">{stageNames.map((_, k) => <i key={k} className={k <= stage ? "on" : ""}></i>)}</span></div>
          )}
        </div>
        <ol className="carousel" aria-label="Projects">
          {cards.map((p) => {
            const di = drawn.findIndex((d) => d.id === p.id), on = current?.id === p.id;
            const body = (<>
              <span className="pc-ph">Phase {p.phase} of 8, {(phaseNames[p.phase] ?? "").toLowerCase()}</span>
              <b>{p.name}</b>
              <span className="pc-pl">{p.place}{p.is_sample ? ", sample" : ""}</span>
              <span className="pc-bar"><i style={{ width: `${Math.round((p.phase / 8) * 100)}%` }}></i></span>
            </>);
            return (
              <li key={p.id}>
                <div className={`pcard${on ? " on" : ""}`}>
                  {di >= 0
                    ? <button type="button" className="pc-main" aria-pressed={on} onClick={() => setIdx(di)}>{body}</button>
                    : <div className="pc-main static">{body}</div>}
                  <Link className="pc-open" href={`/projects/${p.slug}`}>Open project</Link>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
