"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { sunAt, SEASONS } from "@/lib/geo";
import { PLACE_KINDS, type AreaContext, type PlaceKind } from "@/lib/areaContext";
import AddBuilding, { type Overlay } from "./AddBuilding";
import "./area.css";

type Season = keyof typeof SEASONS;
const SEASON_LABEL: Record<Season, string> = { summer: "June", equinox: "March", winter: "December" };
// marker colours for places around the site, by kind (the same in light and dark: they sit on the 3D ground)
const PLACE_COLOUR: Partial<Record<PlaceKind, string>> = {
  mosque: "#2F7D5B", worship: "#2F7D5B", school: "#3A6EA5", clinic: "#B8453A", pharmacy: "#B8453A",
  cafe: "#C98A2B", restaurant: "#C98A2B", grocery: "#C98A2B", bakery: "#C98A2B", salon: "#C98A2B", shop: "#C98A2B", bank: "#C98A2B",
  park: "#6A9A3A", gym: "#6A9A3A",
};
const TOPIC_LABEL = { frontage: "Roads and frontage", places: "Places nearby", neighbours: "Neighbours", sun: "Sun", wind: "Wind", unit: "The unit", data: "Data" };

// The block around the project: buildings from map data (heights estimated where the map gives none), roads, the
// project's pin, and the sun for a chosen month and hour. North is up the screen when the view opens.
export default function AreaView({ projectId, name, scope, mapsUrl, initial }: { projectId: string; name: string; scope: string; mapsUrl: string | null; initial: AreaContext | null }) {
  const [ctx, setCtx] = useState<AreaContext | null>(initial);
  const [link, setLink] = useState(mapsUrl ?? "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [season, setSeason] = useState<Season>("summer");
  const [hour, setHour] = useState(15);
  const [placing, setPlacing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  // a map click someone is waiting for: placing the unit, or a point to line a screenshot up with
  const waiting = useRef<((p: { x: number; y: number }) => void) | null>(null);
  const [picking, setPicking] = useState(false);
  const askMapPoint = (cb: ((p: { x: number; y: number }) => void) | null) => { waiting.current = cb; setPicking(!!cb); };

  async function post(body: object, label: string) {
    setBusy(label); setErr("");
    const r = await fetch(`/api/projects/${projectId}/area`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
    setBusy("");
    if (!r.ok) { setErr(j.error); return; }
    setCtx(j.context);
  }
  async function applyLink() {
    setBusy("Finding the place…"); setErr("");
    const r = await fetch("/api/location", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: link }) });
    const j = await r.json();
    if (!r.ok) { setBusy(""); setErr(j.error); return; }
    await post({ location: j }, "Reading the block from map data…");
  }

  return (
    <section className="area" aria-label={`Area around ${name}`}>
      {ctx ? (
        <AreaScene ctx={ctx} season={season} hour={hour} picking={placing || picking} overlay={overlay} draft={draft}
          onPick={(p) => {
            if (placing) { setPlacing(false); post({ unit: p }, "Reading the unit's sides…"); return; }
            const cb = waiting.current; askMapPoint(null); cb?.(p);
          }} />
      ) : (
        <div className="area-empty">
          <h3>See the block around {name}</h3>
          <p>Paste the Google Maps link of the site. The neighbouring buildings, roads and places (mosques, schools, shops) come from OpenStreetMap, with satellite-traced outlines where it has none, and the sun and wind notes from its position.</p>
        </div>
      )}
      <div className="area-ui">
        <div className="area-tools">
          <div className="seg" role="group" aria-label="Month">
            {(Object.keys(SEASONS) as Season[]).map((s) => <button key={s} type="button" aria-pressed={season === s} onClick={() => setSeason(s)}>{SEASON_LABEL[s]}</button>)}
          </div>
          <label className="area-hour"><span>{String(Math.floor(hour)).padStart(2, "0")}:{hour % 1 ? "30" : "00"}</span>
            <input type="range" min={6} max={18.5} step={0.5} value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="Hour of day" /></label>
          {ctx && <button type="button" className="btn sm ghostb" aria-pressed={placing} onClick={() => setPlacing((v) => !v)}>{placing ? "Click where the unit is" : scope === "interior" ? "Place the unit" : "Move the pin"}</button>}
          {ctx && <button type="button" className="btn sm ghostb" aria-pressed={adding} onClick={() => { setAdding((v) => !v); setOverlay(null); setDraft(null); askMapPoint(null); }}>Add a missing building</button>}
          {ctx && <button type="button" className="btn sm ghostb" disabled={!!busy} onClick={() => post({ refresh: true }, "Reading the block again…")}>Refresh map data</button>}
        </div>
        <form className="area-link" onSubmit={(e) => { e.preventDefault(); if (link.trim()) applyLink(); }}>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Google Maps link or 26.2160, 50.5889" aria-label="Maps link" />
          <button type="submit" className="btn sm" disabled={!link.trim() || !!busy}>{ctx ? "Update" : "Show the block"}</button>
        </form>
        {(busy || err) && <p className={err ? "ferr" : "area-busy"} role={err ? "alert" : "status"}>{err || busy}</p>}
      </div>
      {ctx && adding && (
        <AddBuilding projectId={projectId} origin={ctx.origin} askMapPoint={askMapPoint} picking={picking} setOverlay={setOverlay} setDraft={setDraft}
          onClose={() => { setAdding(false); setOverlay(null); setDraft(null); askMapPoint(null); }}
          onAdded={() => { setAdding(false); setOverlay(null); setDraft(null); post({ reload: true }, "Adding it to the area…"); }} />
      )}
      {ctx && !adding && (
        <div className="area-notes">
          <h3>Site analysis</h3>
          {(Object.keys(TOPIC_LABEL) as (keyof typeof TOPIC_LABEL)[]).map((t) => {
            const ns = ctx.notes.filter((n) => n.topic === t);
            return ns.length ? <div key={t}><b>{TOPIC_LABEL[t]}</b>{ns.map((n, i) => <p key={i}>{n.text}</p>)}</div> : null;
          })}
          <small>Map data © {ctx.source}. Heights of unmapped storeys are estimated.</small>
        </div>
      )}
    </section>
  );
}

const cssVar = (n: string, f: string) => (typeof window === "undefined" ? f : getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f);

function AreaScene({ ctx, season, hour, picking, onPick, overlay, draft }: { ctx: AreaContext; season: Season; hour: number; picking: boolean; onPick: (p: { x: number; y: number }) => void; overlay: Overlay | null; draft: [number, number][] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setSun(az: number, alt: number): void; setPicking(v: boolean): void; setOverlay(o: Overlay | null): void; setDraft(d: [number, number][] | null): void } | null>(null);
  const onPickRef = useRef(onPick);
  useEffect(() => { onPickRef.current = onPick; }, [onPick]);
  const sun = useMemo(() => sunAt(ctx.origin.lat, SEASONS[season], hour), [ctx.origin.lat, season, hour]);

  useEffect(() => {
    const host = box.current!;
    const R = new THREE.WebGLRenderer({ antialias: true });
    R.setPixelRatio(Math.min(2, devicePixelRatio));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const dark = matchMedia("(prefers-color-scheme: dark)").matches || document.documentElement.dataset.theme === "dark";
    scene.background = new THREE.Color(cssVar("--sunk", dark ? "#26231F" : "#EFEBE4"));
    const span = ctx.radius * 1.6;
    const cam = new THREE.PerspectiveCamera(38, 1, 1, span * 8);
    cam.position.set(-span * 0.35, span * 0.75, span * 0.9);
    const ctl = new OrbitControls(cam, R.domElement);
    ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.47; ctl.minDistance = 25; ctl.maxDistance = span * 3;
    const unit = ctx.unit ?? { x: 0, y: 0 };
    ctl.target.set(unit.x, 0, -unit.y);

    scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x3a342c : 0xb9ab95, dark ? 0.7 : 0.85));
    const sunL = new THREE.DirectionalLight(0xfff1dc, 2.6);
    sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048);
    Object.assign(sunL.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 6 });
    sunL.shadow.bias = -0.0004;
    scene.add(sunL, sunL.target);

    const ground = new THREE.Mesh(new THREE.CircleGeometry(span * 1.4, 64), new THREE.MeshStandardMaterial({ color: dark ? 0x3b3630 : 0xe7dccb, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    // roads: a flat strip per segment and a disc at each bend so corners close
    const roadMat = new THREE.MeshStandardMaterial({ color: dark ? 0x1d1b19 : 0x8d8781, roughness: 0.95 });
    const busyMat = new THREE.MeshStandardMaterial({ color: dark ? 0x141312 : 0x6e6964, roughness: 0.95 });
    for (const r of ctx.roads) {
      const m = ["motorway", "trunk", "primary", "secondary", "tertiary"].includes(r.kind) ? busyMat : roadMat;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay);
        if (len < 0.1) continue;
        const seg = new THREE.Mesh(new THREE.PlaneGeometry(len, r.width), m);
        seg.rotation.x = -Math.PI / 2; seg.rotation.z = Math.atan2(by - ay, bx - ax);
        seg.position.set((ax + bx) / 2, 0.05 + (m === busyMat ? 0.02 : 0), -(ay + by) / 2); seg.receiveShadow = true; scene.add(seg);
      }
      for (const [x, y] of r.pts) { const d = new THREE.Mesh(new THREE.CircleGeometry(r.width / 2, 16), m); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.05 + (m === busyMat ? 0.02 : 0), -y); scene.add(d); }
    }

    // buildings: extruded outlines; the one holding the project is picked out in leather
    const leather = new THREE.Color(cssVar("--leather", "#B5652A"));
    const pickable: THREE.Object3D[] = [ground];
    for (const b of ctx.buildings) {
      const shape = new THREE.Shape(b.pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      const isHome = b.contains || (ctx.unit ? pointIn(b.pts, ctx.unit.x, ctx.unit.y) : false);
      const mat = new THREE.MeshStandardMaterial({ color: isHome ? leather : b.estimated ? (dark ? 0x8f887e : 0xf3efe8) : (dark ? 0xa9a196 : 0xffffff), roughness: 0.85, transparent: b.estimated && !isHome, opacity: b.estimated && !isHome ? 0.92 : 1 });
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh); pickable.push(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial({ color: dark ? 0x1a1816 : 0xb9ad9c, transparent: true, opacity: 0.6 }));
      scene.add(edges);
    }

    // the project's pin
    const pin = new THREE.Group();
    const pinMat = new THREE.MeshStandardMaterial({ color: leather, emissive: leather, emissiveIntensity: 0.35 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 12), pinMat); stem.position.y = 7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(2, 20, 16), pinMat); head.position.y = 15;
    const ring = new THREE.Mesh(new THREE.RingGeometry(4, 5, 40), new THREE.MeshBasicMaterial({ color: leather, transparent: true, opacity: 0.8 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2;
    pin.add(stem, head, ring); pin.position.set(unit.x, 0, -unit.y); scene.add(pin);

    // labels: named buildings and each road once, kept as HTML so they stay sharp and readable
    const labels: { el: HTMLSpanElement; p: THREE.Vector3 }[] = [];
    const addLabel = (text: string, p: THREE.Vector3, cls: string) => { const el = document.createElement("span"); el.className = `area-lab ${cls}`; el.textContent = text; host.appendChild(el); labels.push({ el, p }); };
    const roadsSeen = new Set<string>();
    for (const r of ctx.roads) {
      if (!r.name || roadsSeen.has(r.name) || r.pts.length < 2) continue;
      roadsSeen.add(r.name);
      const [x, y] = r.pts[Math.floor(r.pts.length / 2)];
      if (Math.hypot(x, y) < ctx.radius) addLabel(r.name, new THREE.Vector3(x, 1, -y), "road");
    }
    // places around the site: a marker on a stick, coloured by what it is, with its name; the nearest labelled first
    const near = (ctx.places ?? []).filter((p) => Math.hypot(p.x, p.y) < span * 1.3);
    const stickGeo = new THREE.CylinderGeometry(0.25, 0.25, 9, 8), headGeo = new THREE.SphereGeometry(1.6, 16, 12);
    const placeMats = new Map<string, THREE.Material>();
    near.forEach((p, i) => {
      const c = PLACE_COLOUR[p.kind] ?? "#7A746C";
      let m = placeMats.get(c);
      if (!m) { m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 }); placeMats.set(c, m); }
      const top = 9 + Math.max(0, ...ctx.buildings.filter((b) => pointIn(b.pts, p.x, p.y)).map((b) => b.h));
      const stick = new THREE.Mesh(stickGeo, m); stick.position.set(p.x, top - 4.5, -p.y);
      const ball = new THREE.Mesh(headGeo, m); ball.position.set(p.x, top, -p.y);
      scene.add(stick, ball);
      if (i < 30) addLabel(p.name ?? PLACE_KINDS[p.kind], new THREE.Vector3(p.x, top + 3.5, -p.y), `place k-${p.kind}`);
    });
    for (const b of ctx.buildings) if (b.name) { const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length, cy = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length; addLabel(b.name, new THREE.Vector3(cx, b.h + 2, -cy), "bld"); }
    const north = document.createElement("div"); north.className = "area-north"; north.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l5 15-5-3-5 3z" fill="currentColor"/></svg><b>N</b>'; host.appendChild(north);

    let pickingNow = false, downAt = [0, 0];
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const down = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const click = (e: PointerEvent) => {
      // a drag turns the view; only a click picks
      if (!pickingNow || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
      const rc = R.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const h = ray.intersectObjects(pickable, false)[0];
      if (!h) return;
      onPickRef.current({ x: Math.round(h.point.x * 10) / 10, y: Math.round(-h.point.z * 10) / 10 });
    };
    R.domElement.addEventListener("pointerdown", down);
    R.domElement.addEventListener("pointerup", click);

    // a screenshot laid on the ground at its alignment, and the outline being added
    let shot: THREE.Mesh | null = null, sketch: THREE.Object3D | null = null;
    const drop = (o: THREE.Object3D | null) => { if (!o) return; scene.remove(o); o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material & { map?: THREE.Texture }; mt?.map?.dispose(); mt?.dispose?.(); }); };

    const v = new THREE.Vector3();
    const resize = () => { const w = host.clientWidth, h = host.clientHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      ctl.update(); R.render(scene, cam);
      const w = host.clientWidth, h = host.clientHeight;
      for (const l of labels) {
        v.copy(l.p).project(cam);
        const show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        l.el.style.display = show ? "" : "none";
        if (show) l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      }
      north.style.transform = `rotate(${(-ctl.getAzimuthalAngle() * 180) / Math.PI}deg)`;
    };
    tick();

    api.current = {
      setSun(az, alt) {
        const r = Math.PI / 180, d = span * 2;
        const up = Math.max(alt, 2);
        sunL.position.set(unit.x + Math.sin(az * r) * Math.cos(up * r) * d, Math.sin(up * r) * d, -unit.y - Math.cos(az * r) * Math.cos(up * r) * d);
        sunL.target.position.set(unit.x, 0, -unit.y);
        sunL.intensity = alt <= 0 ? 0.05 : 1 + 2.6 * Math.min(1, alt / 35);
        sunL.color.set(alt < 12 ? 0xffc996 : 0xfff1dc);
      },
      setPicking(p) { pickingNow = p; R.domElement.style.cursor = p ? "crosshair" : ""; },
      setOverlay(o) {
        drop(shot); shot = null;
        if (!o) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(o.corners.flatMap(([x, y]) => [x, 0.3, -y]), 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
        g.setIndex([0, 3, 1, 1, 3, 2]);
        const tex = new THREE.TextureLoader().load(o.url); tex.colorSpace = THREE.SRGBColorSpace;
        shot = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }));
        shot.renderOrder = 2; scene.add(shot);
      },
      setDraft(d) {
        drop(sketch); sketch = null;
        if (!d || d.length < 2) return;
        const grp = new THREE.Group();
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(d.map(([x, y]) => new THREE.Vector3(x, 0.6, -y))), new THREE.LineBasicMaterial({ color: leather }));
        grp.add(line);
        if (d.length >= 3) {
          const ex = new THREE.ExtrudeGeometry(new THREE.Shape(d.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 7, bevelEnabled: false }); ex.rotateX(-Math.PI / 2);
          grp.add(new THREE.Mesh(ex, new THREE.MeshStandardMaterial({ color: leather, transparent: true, opacity: 0.45 })));
        }
        sketch = grp; scene.add(grp);
      },
    };

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); R.domElement.removeEventListener("pointerup", click); R.domElement.removeEventListener("pointerdown", down);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose()); });
      // hand the canvas back at once: browsers allow only a handful of live 3D canvases per page, and this one is
      // rebuilt on every edit
      R.dispose(); R.forceContextLoss(); host.replaceChildren(); api.current = null;
    };
  }, [ctx]);

  useEffect(() => { api.current?.setSun(sun.az, sun.alt); }, [sun, ctx]);
  useEffect(() => { api.current?.setPicking(picking); }, [picking, ctx]);
  useEffect(() => { api.current?.setOverlay(overlay); }, [overlay, ctx]);
  useEffect(() => { api.current?.setDraft(draft); }, [draft, ctx]);

  return <div className="area-stage" ref={box} />;
}

function pointIn(pts: [number, number][], x: number, y: number) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
