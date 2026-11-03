"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./interior.css";

// The space itself for interior projects: a cutaway of the unit with the walls nearest the viewer lowered, open
// zones drawn as floor areas, walls only around enclosed rooms, mezzanines as slabs with railings over their voids,
// and stairs between levels. Floors take the finish chosen in the plan below when there is one.

type Room = { r: [number, number, number, number]; id: string; name: string; type: string; enclosed?: boolean };
type Floor = { name: string; level: string; rooms: Room[] };
type Levels = { bases: number[]; heights: number[]; slab?: number };
type Props = { name: string; plan: Record<string, Floor>; levels?: Levels; choices?: Record<string, string>; cat?: unknown[][]; shopfront?: "top" | "bottom" | "left" | "right" | null };

const ENCLOSED = new Set(["bath", "wc", "store", "laundry", "maid", "office", "bedroom", "dress"]);
const TINT: Record<string, number> = { cafe: 0xd9c9b0, retail: 0xdcd2c2, living: 0xd9cdb9, dining: 0xd9cdb9, lobby: 0xd3cabd, entry: 0xd3cabd, stair: 0xc4b9ab, bath: 0xdedcd6, wc: 0xdedcd6, store: 0xcbc2b5, office: 0xd6cfc4, kitchen: 0xd8d4cc };
const lv = (s: string) => parseFloat(s.replace(/[^\d.+-]/g, "")) || 0;

export default function InteriorView({ name, plan, levels, choices = {}, cat = [], shopfront = null }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const floors = Object.entries(plan).filter(([, f]) => f.rooms?.length).sort((a, b) => lv(a[1].level) - lv(b[1].level));
  const [show, setShow] = useState<string>("all");
  const api = useRef<{ show(k: string): void } | null>(null);

  useEffect(() => {
    const host = box.current!;
    const dark = matchMedia("(prefers-color-scheme: dark)").matches || document.documentElement.dataset.theme === "dark";
    const R = new THREE.WebGLRenderer({ antialias: true });
    R.setPixelRatio(Math.min(2, devicePixelRatio));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    host.appendChild(R.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dark ? 0x1d1b18 : 0xeee9e1);

    // storeys, lowest first, with their base level and height
    const bases = floors.map(([, f], i) => levels?.bases?.[i] ?? lv(f.level));
    const heights = floors.map((_, i) => levels?.heights?.[i] ?? 3.2);
    const top = Math.max(...bases.map((b, i) => b + heights[i]));
    const all = floors.flatMap(([, f]) => f.rooms.map((r) => r.r));
    const [X0, X1, Y0, Y1] = [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1])), Math.min(...all.map((r) => r[2])), Math.max(...all.map((r) => r[3]))];
    const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, span = Math.max(X1 - X0, Y1 - Y0);
    const P = (x: number, y: number) => new THREE.Vector3(x - cx, 0, y - cy);   // drawing y (down the sheet) is +Z, toward the viewer

    const env = new THREE.PMREMGenerator(R);
    import("three/examples/jsm/environments/RoomEnvironment.js").then(({ RoomEnvironment }) => {
      const room = new RoomEnvironment(); scene.environment = env.fromScene(room, 0.04).texture; scene.environmentIntensity = 0.35; room.dispose();
    });
    scene.add(new THREE.HemisphereLight(0xfff8ee, dark ? 0x2a2622 : 0xcfc3b0, 1.1));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.2);
    key.position.set(-span * 0.6, top + span, -span * 0.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: span * 4 }); key.shadow.bias = -0.0005;
    scene.add(key);

    const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
    const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; parent.add(b); return b;
    };
    const finishOf = (fk: string, id: string) => {
      const v = choices[`${fk}-${id}:floor`];
      const row = v ? cat.find((c) => c[0] === v) : null;
      return row && typeof row[12] === "string" ? new THREE.Color(row[12] as string).getHex() : null;
    };

    // ground and the unit's slab
    const ground = new THREE.Mesh(new THREE.CircleGeometry(span * 3, 48), mat(dark ? 0x26231f : 0xe4ddd2, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
    boxAt(X1 - X0 + 0.4, 0.2, Y1 - Y0 + 0.4, 0, -0.1, 0, mat(dark ? 0x4a4540 : 0xcfc8bd), scene);

    // shell walls, one per side, lowered when they face the viewer so the inside stays visible
    const wallM = mat(dark ? 0xbdb5aa : 0xf4f0ea, { roughness: 0.9 });
    const glassM = new THREE.MeshPhysicalMaterial({ color: 0xcfe0e6, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, transmission: 0.6 });
    const frameM = mat(0x2b2926, { roughness: 0.5, metalness: 0.4 });
    // the shopfront: given, or the side nearest the reception / entrance
    const ent = floors[0][1].rooms.find((r) => /recep|entr|lobby|foyer|counter/i.test(r.name)) ?? floors[0][1].rooms[0];
    const ec = [(ent.r[0] + ent.r[1]) / 2, (ent.r[2] + ent.r[3]) / 2];
    const dist = { top: ec[1] - Y0, bottom: Y1 - ec[1], left: ec[0] - X0, right: X1 - ec[0] };
    const front = shopfront ?? (Object.entries(dist).sort((a, b) => a[1] - b[1])[0][0] as "top" | "bottom" | "left" | "right");
    const sides = {
      top: { len: X1 - X0, at: P(cx, Y0 - 0.1), rot: 0, n: new THREE.Vector3(0, 0, -1) },
      bottom: { len: X1 - X0, at: P(cx, Y1 + 0.1), rot: 0, n: new THREE.Vector3(0, 0, 1) },
      left: { len: Y1 - Y0, at: P(X0 - 0.1, cy), rot: Math.PI / 2, n: new THREE.Vector3(-1, 0, 0) },
      right: { len: Y1 - Y0, at: P(X1 + 0.1, cy), rot: Math.PI / 2, n: new THREE.Vector3(1, 0, 0) },
    } as const;
    const walls: { g: THREE.Group; n: THREE.Vector3 }[] = [];
    for (const [k, s] of Object.entries(sides)) {
      const g = new THREE.Group(); g.position.copy(s.at); g.rotation.y = s.rot; scene.add(g);
      if (k === front) {
        // glazing in 1.2 m bays with a 1.2 m door opening at the entrance zone, a solid band above
        const bays = Math.max(2, Math.round(s.len / 1.2)), bw = s.len / bays, glazeH = Math.min(3.4, heights[0]);
        const doorAt = k === "top" || k === "bottom" ? ec[0] - cx : ec[1] - cy;
        for (let i = 0; i <= bays; i++) boxAt(0.06, glazeH, 0.12, -s.len / 2 + i * bw, glazeH / 2, 0, frameM, g);
        for (let i = 0; i < bays; i++) {
          const mid = -s.len / 2 + (i + 0.5) * bw;
          if (Math.abs(mid - (k === "left" || k === "right" ? -doorAt : doorAt)) < bw / 2) continue; // the doorway
          const p = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.06, glazeH), glassM); p.position.set(mid, glazeH / 2, 0); g.add(p);
        }
        boxAt(s.len, 0.08, 0.14, 0, glazeH, 0, frameM, g);
        if (top - glazeH > 0.1) boxAt(s.len, top - glazeH, 0.2, 0, glazeH + (top - glazeH) / 2, 0, wallM, g);
      } else boxAt(s.len + 0.4, top, 0.2, 0, top / 2, 0, wallM, g);
      walls.push({ g, n: s.n });
    }

    // storeys
    const groups: Record<string, THREE.Group> = {};
    const labels: { el: HTMLSpanElement; p: THREE.Vector3; f: string; covered: boolean }[] = [];
    floors.forEach(([fk, f], i) => {
      const g = new THREE.Group(); groups[fk] = g; scene.add(g);
      const base = bases[i], h = heights[i];
      const rooms = f.rooms;
      if (i > 0) {
        // a mezzanine or upper floor: slab under its rooms, railing along edges that face a void
        for (const r of rooms) {
          const [x0, x1, y0, y1] = r.r, c = P((x0 + x1) / 2, (y0 + y1) / 2);
          boxAt(x1 - x0, 0.25, y1 - y0, c.x, base - 0.125, c.z, mat(dark ? 0x4a453f : 0x9f968a), g);
        }
        const railM = new THREE.MeshPhysicalMaterial({ color: 0xdde9ec, transparent: true, opacity: 0.35, roughness: 0.05, transmission: 0.5 });
        for (const seg of openEdges(rooms.map((r) => r.r), [X0, X1, Y0, Y1])) {
          const [ax, ay, bx, by] = seg, len = Math.hypot(bx - ax, by - ay), c = P((ax + bx) / 2, (ay + by) / 2);
          const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 1.0, 0.02), railM);
          panel.position.set(c.x, base + 0.5, c.z); panel.rotation.y = ax === bx ? Math.PI / 2 : 0; g.add(panel);
          const rail = boxAt(len, 0.04, 0.05, c.x, base + 1.02, c.z, frameM, g); rail.rotation.y = panel.rotation.y;
        }
      }
      for (const r of rooms) {
        const [x0, x1, y0, y1] = r.r, w = x1 - x0, d = y1 - y0, c = P((x0 + x1) / 2, (y0 + y1) / 2);
        // joinery strips (a cabinet run drawn as a room) become a block, not a room
        if (Math.min(w, d) < 1 && !/stair/i.test(r.type)) {
          boxAt(w, 2.2, d, c.x, base + 1.1, c.z, mat(0xa47f5c, { roughness: 0.6 }), g);
          continue;
        }
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, d - 0.04), mat(finishOf(fk, r.id) ?? TINT[r.type] ?? 0xd6ccbd, { roughness: 0.55 }));
        fl.rotation.x = -Math.PI / 2; fl.position.set(c.x, base + 0.012, c.z); fl.receiveShadow = true; g.add(fl);
        const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => P(x, y).setY(base + 0.02))), new THREE.LineBasicMaterial({ color: dark ? 0x8a8074 : 0x9b8e7c }));
        g.add(edge);
        if (r.enclosed ?? ENCLOSED.has(r.type)) {
          // enclosed rooms get their own walls, with a door toward the middle of the unit
          const wm = mat(dark ? 0xc9c1b5 : 0xf7f4ef);
          const dx = cx - (x0 + x1) / 2, dy = cy - (y0 + y1) / 2;
          const toward = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "top" : "bottom");
          const run = (side: string, len: number, px: number, pz: number, rot: number) => {
            if (side !== toward) { const b = boxAt(len, h - 0.05, 0.1, px, base + (h - 0.05) / 2, pz, wm, g); b.rotation.y = rot; return; }
            const part = (len - 0.9) / 2;
            [-1, 1].forEach((sgn) => { const b = boxAt(part, h - 0.05, 0.1, 0, base + (h - 0.05) / 2, 0, wm, g); b.rotation.y = rot; const off = sgn * (0.45 + part / 2); b.position.set(px + (rot ? 0 : off), b.position.y, pz + (rot ? off : 0)); });
          };
          run("top", w, c.x, c.z - d / 2, 0); run("bottom", w, c.x, c.z + d / 2, 0);
          run("left", d, c.x - w / 2, c.z, Math.PI / 2); run("right", d, c.x + w / 2, c.z, Math.PI / 2);
        }
        if (r.type === "stair" && i === 0 && floors.length > 1) stairs(g, r, c, base, bases[1] - base, /spiral/i.test(r.name), frameM, mat(0x8d6a4b, { roughness: 0.6 }));
        const el = document.createElement("span"); el.className = "int-lab"; el.textContent = r.name; host.appendChild(el);
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        const covered = floors.slice(i + 1).some(([, u]) => u.rooms.some((o) => mx > o.r[0] && mx < o.r[1] && my > o.r[2] && my < o.r[3]));
        labels.push({ el, p: new THREE.Vector3(c.x, base + 0.15, c.z), f: fk, covered });
      }
    });

    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, span * 20);
    cam.position.set(-span * 0.85, top + span * 0.75, span * 1.15);
    const ctl = new OrbitControls(cam, R.domElement);
    ctl.target.set(0, top * 0.3, 0); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49; ctl.minDistance = 3; ctl.maxDistance = span * 4;

    const resize = () => { const w = host.clientWidth, hh = host.clientHeight; R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    const v = new THREE.Vector3(), dir = new THREE.Vector3();
    let visible = "all", raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      ctl.update();
      // cutaway: walls whose outside faces the camera drop to a low stub
      dir.copy(cam.position).sub(ctl.target).setY(0).normalize();
      for (const w of walls) { const facing = w.n.dot(dir) > 0.25; const s = facing ? 0.12 : 1; w.g.scale.y += (s - w.g.scale.y) * 0.18; }
      R.render(scene, cam);
      const W = host.clientWidth, H = host.clientHeight;
      for (const l of labels) {
        v.copy(l.p).project(cam);
        const shownIdx = visible === "all" ? floors.length - 1 : floors.findIndex(([fk]) => fk === visible);
        const li = floors.findIndex(([fk]) => fk === l.f);
        const on = li <= shownIdx && (li === shownIdx || !l.covered) && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
        l.el.style.display = on ? "" : "none";
        if (on) l.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -50%)`;
      }
    };
    tick();
    api.current = {
      show(k) {
        visible = k;
        const idx = floors.findIndex(([fk]) => fk === k);
        floors.forEach(([fk], i) => { groups[fk].visible = k === "all" || i <= idx; });
      },
    };
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); env.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
      R.dispose(); host.replaceChildren(); api.current = null;
    };
    // the plan is fixed for the life of the page; choices change through the plan below and repaint on reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, levels, shopfront]);

  useEffect(() => { api.current?.show(show); }, [show]);

  return (
    <section className="ihero" aria-label={`3D view inside ${name}. Drag to turn it.`}>
      <div className="ihero-stage" ref={box} />
      <div className="ihero-ui">
        <div>
          <div className="kicker">The space</div>
          <h2>{name}</h2>
          <p>Traced from the floor plans. The walls nearest you drop away so you can see in; the shopfront is placed at the entrance and can be moved once doors are added.</p>
        </div>
        {floors.length > 1 && (
          <div className="seg" role="group" aria-label="Show storeys">
            {/* a storey shows itself and everything below it, so the top one is the whole space */}
            {floors.map(([k, f], i) => {
              const last = i === floors.length - 1;
              return <button key={k} type="button" aria-pressed={show === k || (last && show === "all")} onClick={() => setShow(last ? "all" : k)}>{f.name.replace(/\s+floor$/i, "")}</button>;
            })}
          </div>
        )}
      </div>
    </section>
  );
}

// Edges of a set of rectangles that border neither another rectangle nor the unit's outer wall: where a railing goes.
function openEdges(rects: [number, number, number, number][], [X0, X1, Y0, Y1]: [number, number, number, number]) {
  const out: [number, number, number, number][] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.3;
  const minus = (iv: [number, number][], a: number, b: number) => iv.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e]] : [...(a > s ? [[s, a]] : []), ...(b < e ? [[b, e]] : [])]) as [number, number][]);
  rects.forEach((r, i) => {
    const [x0, x1, y0, y1] = r;
    // horizontal edges (top y0, bottom y1)
    for (const [y, side] of [[y0, -1], [y1, 1]] as const) {
      if (near(y, side < 0 ? Y0 : Y1)) continue;
      let iv: [number, number][] = [[x0, x1]];
      rects.forEach((o, j) => { if (j !== i && near(side < 0 ? o[3] : o[2], y)) iv = minus(iv, o[0], o[1]); });
      iv.filter(([s, e]) => e - s > 0.2).forEach(([s, e]) => out.push([s, y, e, y]));
    }
    for (const [x, side] of [[x0, -1], [x1, 1]] as const) {
      if (near(x, side < 0 ? X0 : X1)) continue;
      let iv: [number, number][] = [[y0, y1]];
      rects.forEach((o, j) => { if (j !== i && near(side < 0 ? o[1] : o[0], x)) iv = minus(iv, o[2], o[3]); });
      iv.filter(([s, e]) => e - s > 0.2).forEach(([s, e]) => out.push([x, s, x, e]));
    }
  });
  return out;
}

// A spiral (round stair in a square) or a straight flight along the room's long side, from one level to the next.
function stairs(g: THREE.Group, r: Room, c: THREE.Vector3, base: number, rise: number, spiral: boolean, metal: THREE.Material, tread: THREE.Material) {
  const [x0, x1, y0, y1] = r.r, w = x1 - x0, d = y1 - y0, n = Math.max(12, Math.round(rise / 0.18));
  if (spiral) {
    const rad = Math.min(w, d) / 2 - 0.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, rise + 1, 12), metal); pole.position.set(c.x, base + (rise + 1) / 2, c.z); pole.castShadow = true; g.add(pole);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 1.8;
      const step = new THREE.Mesh(new THREE.BoxGeometry(rad, 0.05, 0.42), tread);
      step.position.set(c.x + Math.cos(a) * rad / 2, base + (k + 1) * (rise / n), c.z + Math.sin(a) * rad / 2);
      step.rotation.y = -a; step.castShadow = true; g.add(step);
    }
    return;
  }
  const along = w >= d, len = Math.max(w, d), across = Math.min(w, d) * 0.9;
  for (let k = 0; k < n; k++) {
    const t = -len / 2 + (k + 0.5) * (len / n);
    const step = new THREE.Mesh(new THREE.BoxGeometry(along ? len / n : across, 0.05, along ? across : len / n), tread);
    step.position.set(c.x + (along ? t : 0), base + (k + 1) * (rise / n), c.z + (along ? 0 : t)); step.castShadow = true; g.add(step);
  }
}
