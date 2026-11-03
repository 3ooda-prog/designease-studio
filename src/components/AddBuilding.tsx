"use client";

import { useState } from "react";
import type { LatLng } from "@/lib/geo";

// Adds a building the public map lacks, from a screenshot (Google Maps satellite works well):
// 1. line the screenshot up with the 3D map by clicking the same two spots on each,
// 2. click the building and let Claude trace its roofline, or click its corners yourself,
// 3. check the name and storeys, and add it to the studio's shared map for every project nearby.

export type Overlay = { url: string; corners: [number, number][] };   // screenshot corners TL, TR, BR, BL in metres
type Pt = [number, number];
type Shot = { url: string; data: string; w: number; h: number };
type Props = {
  projectId: string; origin: LatLng; picking: boolean;
  askMapPoint: (cb: ((p: { x: number; y: number }) => void) | null) => void;
  setOverlay: (o: Overlay | null) => void; setDraft: (d: Pt[] | null) => void;
  onClose: () => void; onAdded: () => void;
};

const MAX = 1568;
async function load(file: Blob): Promise<Shot> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.88);
  return { url, data: url.split(",")[1], w: c.width, h: c.height };
}

// Two matching points fix scale, turn and position (a similarity transform), done with complex numbers:
// screen pixels (y down) become u - iv, metres east/north become x + iy, and map = a * pixel + b.
function solve(pairs: { img: Pt; map: Pt }[]) {
  const [p, q] = pairs;
  const w1 = [p.img[0], -p.img[1]], w2 = [q.img[0], -q.img[1]], z1 = p.map, z2 = q.map;
  const dw = [w2[0] - w1[0], w2[1] - w1[1]], dz = [z2[0] - z1[0], z2[1] - z1[1]];
  const den = dw[0] ** 2 + dw[1] ** 2;
  if (den < 1) return null;
  const a = [(dz[0] * dw[0] + dz[1] * dw[1]) / den, (dz[1] * dw[0] - dz[0] * dw[1]) / den];
  const b = [z1[0] - (a[0] * w1[0] - a[1] * w1[1]), z1[1] - (a[0] * w1[1] + a[1] * w1[0])];
  return (u: number, v: number): Pt => { const wr = u, wi = -v; return [a[0] * wr - a[1] * wi + b[0], a[0] * wi + a[1] * wr + b[1]]; };
}

export default function AddBuilding({ projectId, origin, picking, askMapPoint, setOverlay, setDraft, onClose, onAdded }: Props) {
  const [shot, setShot] = useState<Shot | null>(null);
  const [pairs, setPairs] = useState<{ img: Pt; map: Pt }[]>([]);
  const [pending, setPending] = useState<Pt | null>(null);
  const [mode, setMode] = useState<"trace" | "draw">("trace");
  const [outline, setOutline] = useState<Pt[]>([]);
  const [info, setInfo] = useState({ name: "", storeys: "2", kind: "commercial", note: "" });
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const toMap = pairs.length === 2 ? solve(pairs) : null;
  const stage = !shot ? "shot" : !toMap ? "align" : outline.length < 3 || (mode === "draw" && !info.note) ? "building" : "details";

  async function choose(file: Blob | null | undefined) {
    if (!file || !file.type.startsWith("image/")) return;
    setErr(""); setPairs([]); setOutline([]); setPending(null); setOverlay(null); setDraft(null);
    setShot(await load(file));
  }
  const showOutline = (o: Pt[], f = toMap) => { setOutline(o); if (f) setDraft(o.map(([u, v]) => f(u, v))); };

  async function clickImage(e: React.MouseEvent<HTMLDivElement>) {
    if (!shot || busy) return;
    const r = e.currentTarget.getBoundingClientRect();
    const u = ((e.clientX - r.left) / r.width) * shot.w, v = ((e.clientY - r.top) / r.height) * shot.h;
    if (stage === "align") {
      if (picking) return;
      setPending([u, v]);
      askMapPoint((p) => {
        const next = [...pairs, { img: [u, v] as Pt, map: [p.x, p.y] as Pt }];
        setPairs(next); setPending(null);
        const f = next.length === 2 ? solve(next) : null;
        if (f) setOverlay({ url: shot.url, corners: [f(0, 0), f(shot.w, 0), f(shot.w, shot.h), f(0, shot.h)] });
      });
      return;
    }
    if (mode === "draw") { showOutline([...outline, [u, v]]); return; }
    // trace: Claude outlines the building around the click
    setBusy("Claude is tracing the building…"); setErr("");
    const res = await fetch("/api/map/trace", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: shot.data, width: shot.w, height: shot.h, point: { x: u, y: v } }) });
    const j = await res.json().catch(() => ({ error: `Server error ${res.status}` }));
    setBusy("");
    if (!res.ok || !Array.isArray(j.outline)) { setErr(j.error ?? "The tracing service didn't answer. Sign in again, or draw the corners yourself."); return; }
    showOutline(j.outline);
    setInfo({ name: j.name || "", storeys: String(Math.round(j.storeys) || 2), kind: j.kind === "other" ? "building" : j.kind, note: `Traced by Claude (${j.confidence} confidence). ${j.note}`.trim() });
  }

  async function add() {
    if (!toMap) return;
    setBusy("Adding to the map…"); setErr("");
    const res = await fetch("/api/map/buildings", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, origin, outline: outline.map(([u, v]) => toMap(u, v)), name: info.name, kind: info.kind, storeys: Number(info.storeys), source: mode === "draw" ? "drawn" : "traced", note: info.note }) });
    const j = await res.json().catch(() => ({ error: `Server error ${res.status}` }));
    setBusy("");
    if (!res.ok || !j.ok) { setErr(j.error ?? "Couldn't add it. Sign in again and retry."); return; }
    onAdded();
  }

  const step = (n: number, on: boolean, text: string) => <li className={on ? "on" : ""}><b>{n}</b>{text}</li>;
  return (
    <div className="area-notes addb" onPaste={(e) => choose([...e.clipboardData.items].find((i) => i.type.startsWith("image/"))?.getAsFile())}>
      <div className="addb-head"><h3>Add a missing building</h3><button type="button" className="linkb" onClick={onClose}>Close</button></div>
      <ol className="addb-steps">
        {step(1, stage === "shot", "Add a screenshot of the building from Google Maps (satellite view is clearest). You can paste it here.")}
        {step(2, stage === "align", "Line it up: click a sharp corner or road junction on the screenshot, then the same spot on the 3D map. Do this twice, far apart.")}
        {step(3, stage === "building", mode === "trace" ? "Click the building on the screenshot and Claude traces its roof outline." : "Click each corner of the building on the screenshot, in order, then press Finish.")}
        {step(4, stage === "details", "Check its name and storeys, then add it to the map.")}
      </ol>
      {!shot ? (
        <label className="drop addb-drop"><input type="file" accept="image/*" onChange={(e) => choose(e.target.files?.[0])} hidden />Choose a screenshot, or paste one</label>
      ) : (
        <>
          <div className={`addb-img${stage === "align" && !picking ? " pick" : stage === "building" ? " pick" : ""}`} onClick={clickImage} style={{ aspectRatio: `${shot.w} / ${shot.h}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.url} alt="Screenshot to trace" />
            <svg viewBox={`0 0 ${shot.w} ${shot.h}`} aria-hidden="true">
              {pairs.map((p, i) => <g key={i}><circle cx={p.img[0]} cy={p.img[1]} r={shot.w / 90} /><text x={p.img[0] + shot.w / 60} y={p.img[1]}>{i + 1}</text></g>)}
              {pending && <circle className="pend" cx={pending[0]} cy={pending[1]} r={shot.w / 90} />}
              {outline.length > 0 && <polygon points={outline.map((p) => p.join(",")).join(" ")} />}
            </svg>
          </div>
          {stage === "align" && <p className="addb-hint">{picking ? `Now click the same spot on the 3D map (point ${pairs.length + 1} of 2).` : `Click point ${pairs.length + 1} of 2 on the screenshot.`}</p>}
          {toMap && (
            <div className="addb-row">
              <div className="seg" role="group" aria-label="How to outline">
                <button type="button" aria-pressed={mode === "trace"} onClick={() => { setMode("trace"); showOutline([]); setDraft(null); }}>Claude traces it</button>
                <button type="button" aria-pressed={mode === "draw"} onClick={() => { setMode("draw"); showOutline([]); setDraft(null); setInfo((i) => ({ ...i, note: "" })); }}>I&apos;ll click corners</button>
              </div>
              {mode === "draw" && outline.length >= 3 && !info.note && <button type="button" className="btn sm" onClick={() => setInfo((i) => ({ ...i, note: "Drawn by hand from a screenshot." }))}>Finish</button>}
              {outline.length > 0 && <button type="button" className="linkb" onClick={() => { showOutline([]); setDraft(null); if (mode === "draw") setInfo((i) => ({ ...i, note: "" })); }}>Clear outline</button>}
              <button type="button" className="linkb" onClick={() => { setPairs([]); setOverlay(null); setDraft(null); setOutline([]); }}>Redo alignment</button>
            </div>
          )}
          {stage === "details" && (
            <div className="addb-form">
              <label className="fld"><span>Name</span><input value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} placeholder="e.g. Adliya Plaza" /></label>
              <label className="fld"><span>Storeys</span><input value={info.storeys} onChange={(e) => setInfo({ ...info, storeys: e.target.value })} inputMode="numeric" /></label>
              <label className="fld"><span>Kind</span><select value={info.kind} onChange={(e) => setInfo({ ...info, kind: e.target.value })}>{["commercial", "retail", "mixed", "apartments", "office", "house", "building"].map((k) => <option key={k}>{k}</option>)}</select></label>
              {info.note && <p className="addb-hint">{info.note}</p>}
              <button type="button" className="btn" disabled={!!busy} onClick={add}>Add to the map</button>
            </div>
          )}
          <button type="button" className="linkb" onClick={() => { setShot(null); setPairs([]); setOutline([]); setOverlay(null); setDraft(null); }}>Use another screenshot</button>
        </>
      )}
      {(busy || err) && <p className={err ? "ferr" : "area-busy"} role={err ? "alert" : "status"}>{err || busy}</p>}
      <small>Buildings added here join the studio&apos;s shared map, so every nearby project sees them.</small>
    </div>
  );
}
