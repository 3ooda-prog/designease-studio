"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SAMPLE_SITE } from "@/lib/sampleSite";

type Stage = { name: string; desc: string; gate: string };

// Opening view: the sample villa builds from bare land to keys, then loops, as the studio hero does.
export default function LandingHero({ stages }: { stages: Stage[] }) {
  const hero = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (!hero.current || !host.current) return;
    const h = hero.current, slot = host.current;
    const canvas = document.createElement("canvas");
    canvas.className = "scene";
    canvas.setAttribute("aria-label", "3D view of a sample villa in Hamala, building from bare land to handover");
    slot.replaceChildren(canvas);
    let scene: { destroy(): void; env(e: string): void; stage(s: number): void } | null = null, cancelled = false;
    import("@/engine/scene.js").then(({ buildScene, ENVS }) => {
      if (cancelled) return;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const last = 5;
      let s = reduce ? last : 0, t = 0, hold = 0, envT = 0, envI = 1;
      const setEnv = (e: string) => { h.querySelectorAll<HTMLElement>(".sky").forEach((k) => k.classList.toggle("on", k.dataset.env === e)); scene?.env(e); };
      setStage(s);
      scene = buildScene(h, canvas, SAMPLE_SITE, { startStage: s, az: -1.7, tick: reduce ? null : (dt: number) => {
        t += dt; envT += dt;
        if (envT > 7) { envT = 0; envI = (envI + 1) % 4; setEnv(ENVS[envI]); }
        if (s < last) { if (t > 3.4) { t = 0; s++; scene?.stage(s); setStage(s); } }
        else { hold += dt; if (hold > 7) { hold = 0; t = 0; s = 0; scene?.stage(s); setStage(s); } }
      } });
      scene?.env(ENVS[envI]);
    });
    return () => { cancelled = true; scene?.destroy(); };
  }, []);

  const now = stages[stage];
  return (
    <section className="hero lp-hero" ref={hero} aria-label="DesignEase">
      <div className="sky" data-env="dawn"></div>
      <div className="sky on" data-env="noon"></div>
      <div className="sky" data-env="dusk"></div>
      <div className="sky" data-env="night"></div>
      <div ref={host} style={{ display: "contents" }}></div>
      <div className="nogl">The 3D view needs WebGL, which this browser has turned off.</div>
      <div className="scrim"></div>
      <div className="wrap hero-ui">
        <div className="stage-title lp-title">
          <div className="kicker">Homes in Bahrain, designed and built in the open</div>
          <h1>See your home before it&apos;s built.</h1>
          <p>DesignEase brings you, your design studio and your suppliers onto one plan, from the title deed to the keys. Every finish is picked in 3D, every payment waits for its inspection.</p>
          <div className="lp-ctas">
            <a className="btn lp-btn" href="#enquire">Book a consultation</a>
            <Link className="lp-ghost" href="/login">Sign in</Link>
          </div>
        </div>
        {now && (
          <div className="lp-stage" aria-live="polite">
            <div className="lp-stage-h"><span>Sample villa, Hamala</span><b>{now.name}</b></div>
            <p>{now.desc}</p>
            <div className="lp-gate"><span>Moves on when</span> {now.gate.charAt(0).toLowerCase() + now.gate.slice(1)}</div>
            <span className="ddots">{stages.map((_, k) => <i key={k} className={k <= stage ? "on" : ""}></i>)}</span>
          </div>
        )}
      </div>
    </section>
  );
}
