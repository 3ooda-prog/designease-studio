"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { clampOpening, DEFAULT_WIDTH, estimatedOpenings, newId, OPENING_LABEL, type Box, type InteriorSetup, type Opening, type OpeningKind, type Side } from "@/lib/openings";
import { moveEdge, scalePlan, sideLength, WALL_SIDES, wallsOf, type Counter, type Plan, type PlanRoom, type WallSide } from "@/lib/rooms";
import RoomList from "./RoomList";
import "./interior.css";

// The space itself for interior projects: a cutaway of the unit with the walls nearest the viewer lowered, open
// zones drawn as floor areas, walls only around enclosed rooms, mezzanines as slabs with railings over their voids,
// and stairs between levels. Floors take the finish chosen in the plan below when there is one.

type Room = { r: [number, number, number, number]; id: string; name: string; type: string; enclosed?: boolean };
type Floor = { name: string; level: string; rooms: Room[]; items?: Counter[] };
type Levels = { bases: number[]; heights: number[]; slab?: number };
type Around = { name: string; kind: string; side: Side };
type Props = { name: string; plan: Record<string, Floor>; levels?: Levels; choices?: Record<string, string>; cat?: unknown[][]; projectId?: string; setup?: InteriorSetup | null; editable?: boolean; estimate?: string; surroundings?: Around[] };
type Tool = OpeningKind | "remove";

const ENCLOSED = new Set(["bath", "wc", "store", "laundry", "maid", "office", "bedroom", "dress"]);
const TINT: Record<string, number> = { cafe: 0xd9c9b0, retail: 0xdcd2c2, living: 0xd9cdb9, dining: 0xd9cdb9, lobby: 0xd3cabd, entry: 0xd3cabd, stair: 0xc4b9ab, bath: 0xdedcd6, wc: 0xdedcd6, store: 0xcbc2b5, office: 0xd6cfc4, kitchen: 0xd8d4cc };
const lv = (s: string) => parseFloat(s.replace(/[^\d.+-]/g, "")) || 0;

export default function InteriorView({ name, plan: givenPlan, levels, choices = {}, cat = [], projectId, setup = null, editable = false, estimate, surroundings = [] }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<Record<string, Floor>>(givenPlan);
  const floors = useMemo(() => Object.entries(plan).filter(([, f]) => f.rooms?.length).sort((a, b) => lv(a[1].level) - lv(b[1].level)), [plan]);
  // the unit's outline: the box around every room on every storey
  const outline = useMemo<Box>(() => {
    const all = floors.flatMap(([, f]) => f.rooms.map((r) => r.r));
    return [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1])), Math.min(...all.map((r) => r[2])), Math.max(...all.map((r) => r[3]))];
  }, [floors]);
  const [show, setShow] = useState<string>("all");
  const [ops, setOps] = useState<Opening[]>(() => setup?.openings ?? estimatedOpenings(floors[0]?.[1].rooms ?? [], outline, floors[0]?.[0] ?? "G"));
  const [source, setSource] = useState(setup?.source ?? "estimated");
  const [panel, setPanel] = useState<null | "openings" | "rooms">(null);
  const editing = panel === "openings";
  const [sel, setSel] = useState<{ floor: string; id: string } | null>(null);
  const [roomsSaved, setRoomsSaved] = useState("");
  const roomTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRoom = useRef((floor: string, id: string) => setSel({ floor, id }));
  const [tool, setTool] = useState<Tool>("door");
  const [width, setWidth] = useState(String(DEFAULT_WIDTH.door));
  const [saved, setSaved] = useState("");
  const api = useRef<{ show(k: string): void; setMode(m: "view" | "openings" | "rooms" | "person"): void; select(key: string | null): void; person(on: boolean): void } | null>(null);
  // a person standing in the space, for scale: on or off, and where they stand (kept across redraws)
  const [personOn, setPersonOn] = useState(false);
  const personAt = useRef<THREE.Vector3 | null>(null);
  // worktop choices for counters: stone, porcelain and solid surfaces from the catalogue rows the plan already has
  const tops = useMemo(() => cat.filter((c) => /marble|stone|porcelain|quartz|granite|terrazzo|travertine|onyx|compact|solid|gres/i.test(String(c[2]))).map((c) => ({ id: String(c[0]), name: String(c[1]) })), [cat]);
  const view = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const onWall = useRef<(hit: { side: Side; floor: string; along: number; id?: string }) => void>(() => {});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // names in the 3D: off unless asked for, and shown while the room list is open
  const [labelsOn, setLabelsOn] = useState(false);
  const showLabels = useRef(false);
  useEffect(() => { showLabels.current = labelsOn || panel === "rooms"; }, [labelsOn, panel]);
  // undo: the plan and openings as they were before each change (quick edits in a row, like typing a name, count once)
  const hist = useRef<{ plan: Record<string, Floor>; ops: Opening[] }[]>([]);
  const lastPush = useRef(0);
  const [canUndo, setCanUndo] = useState(false);
  const remember = () => {
    const now = Date.now();
    if (now - lastPush.current > 800) { hist.current.push({ plan, ops }); if (hist.current.length > 60) hist.current.shift(); setCanUndo(true); }
    lastPush.current = now;
  };
  // dragging in the 3D: a counter to a new spot, a room's edge to a new line
  const onCounterMove = useRef<(floor: string, id: string, x: number, y: number) => void>(() => {});
  const onEdge = useRef<(floor: string, id: string, side: WallSide, to: number) => void>(() => {});

  // a person's change is saved shortly after the last click, and marks the openings as set by hand
  function change(next: Opening[]) {
    remember();
    setOps(next); setSource("hand");
    if (!projectId) return;
    setSaved("Saving…");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/projects/${projectId}/openings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ openings: next }) });
      setSaved(r.ok ? "Saved" : "Couldn't save. Check you're signed in.");
    }, 600);
  }
  // the room list's changes: shown at once, saved shortly after the last edit, marked as checked by the studio
  function changeRooms(next: Plan, nextOps?: Opening[]) {
    remember();
    setPlan(next as Record<string, Floor>);
    if (nextOps) { setOps(nextOps); setSource("hand"); }
    if (!projectId) return;
    setRoomsSaved("Saving…");
    if (roomTimer.current) clearTimeout(roomTimer.current);
    roomTimer.current = setTimeout(async () => {
      const r = await fetch(`/api/projects/${projectId}/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: next, ...(nextOps ? { openings: nextOps } : {}) }) });
      const j = await r.json().catch(() => ({}));
      setRoomsSaved(r.ok ? "Saved" : j.error ?? "Couldn't save. Check you're signed in.");
    }, 700);
  }
  // step back one change, and save the plan and openings as they were
  function undo() {
    const prev = hist.current.pop();
    setCanUndo(hist.current.length > 0);
    if (!prev) return;
    lastPush.current = 0;
    setPlan(prev.plan); setOps(prev.ops);
    if (!projectId) return;
    setRoomsSaved("Saving…"); setSaved("Saving…");
    fetch(`/api/projects/${projectId}/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: prev.plan, openings: prev.ops }) })
      .then((r) => { const m = r.ok ? "Saved" : "Couldn't save. Check you're signed in."; setRoomsSaved(m); setSaved(m); });
  }
  useEffect(() => {
    onCounterMove.current = (fk, id, x, y) => changeRooms({ ...plan, [fk]: { ...plan[fk], items: (plan[fk].items ?? []).map((c) => (c.id === id ? { ...c, x, y } : c)) } } as Plan);
    onEdge.current = (fk, id, side, to) => changeRooms({ ...plan, [fk]: moveEdge(plan[fk] as Plan[string], id, side, to) } as Plan);
  });
  // Ctrl+Z (or ⌘Z) steps back while editing, unless the cursor is in a box
  useEffect(() => {
    if (!editable) return;
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      if ((e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      e.preventDefault(); undo();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => {
    onWall.current = ({ side, floor, along, id }) => {
      if (tool === "remove") {
        const hit = ops.find((o) => o.id === id) ?? ops.find((o) => o.wall === side && o.floor === floor && along >= o.at && along <= o.at + o.width && o.kind !== "shopfront")
          ?? ops.find((o) => o.wall === side && o.floor === floor && along >= o.at && along <= o.at + o.width);
        if (hit) change(ops.filter((o) => o !== hit));
        return;
      }
      const w = Math.max(0.3, Number(width) || DEFAULT_WIDTH[tool]);
      change([...ops, clampOpening({ id: newId(), kind: tool, wall: side, floor, at: along - w / 2, width: w }, outline)]);
    };
  });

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
    const [X0, X1, Y0, Y1] = outline;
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

    // shell walls: a group per side (lowered when it faces the viewer so the inside stays visible), and on each side a
    // band per storey cut by that storey's doors, windows and shopfront
    const wallM = mat(dark ? 0xbdb5aa : 0xf4f0ea, { roughness: 0.9 });
    const glassM = new THREE.MeshPhysicalMaterial({ color: 0xcfe0e6, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, transmission: 0.6 });
    const frameM = mat(0x2b2926, { roughness: 0.5, metalness: 0.4 });
    const sides: Record<Side, { len: number; at: THREE.Vector3; rot: number; n: THREE.Vector3 }> = {
      top: { len: X1 - X0, at: P(cx, Y0 - 0.1), rot: 0, n: new THREE.Vector3(0, 0, -1) },
      bottom: { len: X1 - X0, at: P(cx, Y1 + 0.1), rot: 0, n: new THREE.Vector3(0, 0, 1) },
      left: { len: Y1 - Y0, at: P(X0 - 0.1, cy), rot: Math.PI / 2, n: new THREE.Vector3(-1, 0, 0) },
      right: { len: Y1 - Y0, at: P(X1 + 0.1, cy), rot: Math.PI / 2, n: new THREE.Vector3(1, 0, 0) },
    };
    const walls: { g: THREE.Group; n: THREE.Vector3 }[] = [];
    const pick: THREE.Object3D[] = [];
    for (const k of Object.keys(sides) as Side[]) {
      const sd = sides[k];
      const g = new THREE.Group(); g.position.copy(sd.at); g.rotation.y = sd.rot; scene.add(g);
      // side walls are turned a quarter, so along the wall runs against their local x
      const loc = (a: number) => (k === "left" || k === "right" ? sd.len / 2 - a : a - sd.len / 2);
      const ext = k === "top" || k === "bottom" ? 0.2 : 0;   // top and bottom run past the corners to close them
      floors.forEach(([fk], i) => {
        const y0 = bases[i], y1 = i + 1 < floors.length ? bases[i + 1] : top, h = y1 - y0;
        const piece = (a0: number, a1: number, b0: number, b1: number, m: THREE.Material, id?: string, depth = 0.2) => {
          if (a1 - a0 < 0.02 || b1 - b0 < 0.02) return null;
          const p = boxAt(a1 - a0, b1 - b0, depth, loc((a0 + a1) / 2), (b0 + b1) / 2, 0, m, g);
          p.userData = { side: k, floor: fk, id }; pick.push(p); return p;
        };
        const here = ops.filter((o) => o.wall === k && o.floor === fk).map((o) => clampOpening(o, outline));
        const fronts = here.filter((o) => o.kind === "shopfront");
        const within = (o: Opening) => fronts.some((sf) => o.at >= sf.at - 0.01 && o.at + o.width <= sf.at + sf.width + 0.01);
        const cuts = [...fronts, ...here.filter((o) => o.kind !== "shopfront" && !within(o))].sort((p, q) => p.at - q.at);
        let from = -ext;
        for (const o of cuts) { piece(from, Math.max(from, o.at), y0, y1, wallM); from = Math.max(from, o.at + o.width); }
        piece(from, sd.len + ext, y0, y1, wallM);
        for (const o of cuts) {
          const a0 = o.at, a1 = o.at + o.width;
          if (o.kind === "door" || o.kind === "opening") {
            const head = Math.min(o.kind === "door" ? 2.2 : 2.4, h - 0.1);
            piece(a0, a1, y0 + head, y1, wallM, o.id);
            if (o.kind === "door") { piece(a0, a0 + 0.05, y0, y0 + head, frameM, o.id, 0.24); piece(a1 - 0.05, a1, y0, y0 + head, frameM, o.id, 0.24); piece(a0, a1, y0 + head - 0.05, y0 + head, frameM, o.id, 0.24); }
          } else if (o.kind === "window") {
            const sill = 0.9, head = Math.min(2.2, h - 0.2);
            piece(a0, a1, y0, y0 + sill, wallM, o.id); piece(a0, a1, y0 + head, y1, wallM, o.id);
            piece(a0, a1, y0 + sill, y0 + sill + 0.05, frameM, o.id, 0.24); piece(a0, a1, y0 + head - 0.05, y0 + head, frameM, o.id, 0.24);
            const gl = new THREE.Mesh(new THREE.PlaneGeometry(o.width, head - sill), glassM); gl.position.set(loc((a0 + a1) / 2), y0 + (sill + head) / 2, 0); gl.userData = { side: k, floor: fk, id: o.id }; g.add(gl); pick.push(gl);
          } else {
            // shopfront: glazing in bays of about 1.2 m up to a transom, solid wall above; doors inside it stay open
            const glazeTop = Math.min(h - 0.15, 3.4);
            piece(a0, a1, y0 + glazeTop, y1, wallM, o.id);
            piece(a0, a1, y0 + glazeTop - 0.08, y0 + glazeTop, frameM, o.id, 0.14); piece(a0, a1, y0, y0 + 0.08, frameM, o.id, 0.14);
            const doors = here.filter((d) => d.kind !== "shopfront" && within(d) && d.at >= a0 - 0.01 && d.at + d.width <= a1 + 0.01);
            const bays = Math.max(1, Math.round(o.width / 1.2)), bw = o.width / bays;
            for (let n = 0; n <= bays; n++) piece(a0 + n * bw - 0.03, a0 + n * bw + 0.03, y0, y0 + glazeTop, frameM, o.id, 0.12);
            for (let n = 0; n < bays; n++) {
              const m0 = a0 + n * bw, m1 = m0 + bw;
              if (doors.some((d) => d.at < m1 - 0.05 && d.at + d.width > m0 + 0.05)) continue;
              const gl = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.06, glazeTop - 0.16), glassM); gl.position.set(loc((m0 + m1) / 2), y0 + glazeTop / 2, 0); gl.userData = { side: k, floor: fk, id: o.id }; g.add(gl); pick.push(gl);
            }
            for (const d of doors) { piece(d.at, d.at + 0.06, y0, y0 + 2.3, frameM, d.id, 0.2); piece(d.at + d.width - 0.06, d.at + d.width, y0, y0 + 2.3, frameM, d.id, 0.2); piece(d.at, d.at + d.width, y0 + 2.25, y0 + 2.3, frameM, d.id, 0.2); }
          }
        }
      });
      walls.push({ g, n: sd.n });
    }

    // storeys
    const groups: Record<string, THREE.Group> = {};
    const roomPick: THREE.Object3D[] = [], roomMesh: Record<string, THREE.Mesh> = {};
    const counterPick: THREE.Object3D[] = [], counterGroups: Record<string, { g: THREE.Group; ct: Counter; base: number }> = {};
    const roomAt: Record<string, { r: Room; base: number }> = {};
    // what lies beyond each wall (neighbouring units, parking, the passage), written on the ground just outside it
    const outside: { el: HTMLSpanElement; p: THREE.Vector3 }[] = [];
    (Object.keys(sides) as Side[]).forEach((k) => {
      const here = surroundings.filter((a) => a.side === k);
      if (!here.length) return;
      const el = document.createElement("span"); el.className = "int-lab around"; el.textContent = here.map((a) => a.name).join(" · "); host.appendChild(el);
      const off = 1.4, at = k === "top" ? P(cx, Y0 - off) : k === "bottom" ? P(cx, Y1 + off) : k === "left" ? P(X0 - off, cy) : P(X1 + off, cy);
      outside.push({ el, p: at.setY(0.05) });
    });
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
          const j = boxAt(w, 2.2, d, c.x, base + 1.1, c.z, mat(0xa47f5c, { roughness: 0.6 }), g);
          j.userData = { floor: fk, room: r.id }; roomPick.push(j); roomMesh[`${fk}:${r.id}`] = j;
          continue;
        }
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, d - 0.04), mat(finishOf(fk, r.id) ?? TINT[r.type] ?? 0xd6ccbd, { roughness: 0.55 }));
        fl.rotation.x = -Math.PI / 2; fl.position.set(c.x, base + 0.012, c.z); fl.receiveShadow = true; g.add(fl);
        fl.userData = { floor: fk, room: r.id }; roomPick.push(fl); roomMesh[`${fk}:${r.id}`] = fl; roomAt[`${fk}:${r.id}`] = { r, base };
        const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => P(x, y).setY(base + 0.02))), new THREE.LineBasicMaterial({ color: dark ? 0x8a8074 : 0x9b8e7c }));
        g.add(edge);
        {
          // the room's own walls, side by side, each with its doors and openings (a walled room with none set gets
          // walls inside the unit and one door toward the middle)
          const wm = mat(dark ? 0xc9c1b5 : 0xf7f4ef);
          const ws = wallsOf({ ...r, enclosed: r.enclosed ?? ENCLOSED.has(r.type) } as PlanRoom, outline), H = h - 0.05;
          for (const k of WALL_SIDES) {
            const wl = ws[k];
            if (!wl.on) continue;
            const len = sideLength(r as PlanRoom, k), horiz = k === "top" || k === "bottom";
            const sx = k === "right" ? x1 : x0, sy = k === "bottom" ? y1 : y0;
            // a piece of wall from a to b along the side, between heights lo and hi
            const seg = (a: number, b2: number, lo: number, hi: number, m: THREE.Material, t = 0.1) => {
              if (b2 - a < 0.02 || hi - lo < 0.02) return;
              const pc = horiz ? P(sx + (a + b2) / 2, sy) : P(sx, sy + (a + b2) / 2);
              const bx = boxAt(b2 - a, hi - lo, t, pc.x, base + (lo + hi) / 2, pc.z, m, g); if (!horiz) bx.rotation.y = Math.PI / 2;
            };
            const gaps = wl.gaps.map((q) => ({ ...q, at: Math.max(0, Math.min(q.at, len - 0.3)), w: Math.min(q.w, len) })).sort((p, q) => p.at - q.at);
            let from = 0;
            for (const q of gaps) { seg(from, Math.max(from, q.at), 0, H, wm); from = Math.max(from, q.at + q.w); }
            seg(from, len, 0, H, wm);
            for (const q of gaps) {
              const a = q.at, b2 = Math.min(len, q.at + q.w);
              if (q.kind === "door") {
                const head = Math.min(2.2, H - 0.1);
                seg(a, b2, head, H, wm);
                seg(a, a + 0.05, 0, head, frameM, 0.14); seg(b2 - 0.05, b2, 0, head, frameM, 0.14); seg(a, b2, head - 0.05, head, frameM, 0.14);
              }
            }
          }
        }
        if (r.type === "stair" && i === 0 && floors.length > 1) stairs(g, r, c, base, bases[1] - base, /spiral/i.test(r.name), frameM, mat(0x8d6a4b, { roughness: 0.6 }));
        const el = document.createElement("span"); el.className = "int-lab"; el.textContent = r.name; host.appendChild(el);
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        const covered = floors.slice(i + 1).some(([, u]) => u.rooms.some((o) => mx > o.r[0] && mx < o.r[1] && my > o.r[2] && my < o.r[3]));
        labels.push({ el, p: new THREE.Vector3(c.x, base + 0.15, c.z), f: fk, covered });
      }
      const BODY: Record<string, Partial<THREE.MeshStandardMaterialParameters>> = {
        // body colours a shade deeper than a light floor, so joinery reads as a piece standing in the room
        laminate: { color: 0xb9ad9c, roughness: 0.6 }, veneer: { color: 0xa47f5c, roughness: 0.55 }, stainless: { color: 0xc9ccd0, roughness: 0.3, metalness: 0.85 },
        painted: { color: 0xd3cbbf, roughness: 0.5 },
      };
      const kickM = mat(0x2b2926, { roughness: 0.7 }), edgeM = new THREE.LineBasicMaterial({ color: dark ? 0x141210 : 0x3a352f, transparent: true, opacity: 0.7 });
      // a thin dark line round each block, as on a drawing
      const outlineOf = (m: THREE.Mesh) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), edgeM); l.position.copy(m.position); m.parent?.add(l); };
      for (const ct of f.items ?? []) {
        const row = ct.top ? cat.find((r) => String(r[0]) === ct.top) : null;
        const topCol = row && typeof row[12] === "string" ? new THREE.Color(row[12] as string) : new THREE.Color(0xdcd6cc);
        const topM = new THREE.MeshPhysicalMaterial({ color: topCol, roughness: 0.25, clearcoat: 0.6 });
        const face = row && typeof row[18] === "string" ? String(row[18]).split("#")[0] : null;
        if (face) new THREE.TextureLoader().setCrossOrigin("anonymous").load(face, (tx) => { tx.colorSpace = THREE.SRGBColorSpace; topM.map = tx; topM.color.set(0xffffff); topM.needsUpdate = true; });
        const bodyM = ct.body === "stone" ? topM : mat(0xe9e4da, BODY[ct.body] ?? BODY.laminate);
        const c = P(X0 + ct.x + ct.w / 2, Y0 + ct.y + ct.d / 2), TT = 0.03;
        const cg = new THREE.Group(); cg.position.set(c.x, 0, c.z); g.add(cg);
        // a dark recessed plinth at the floor, the body on it, the worktop on top
        const KICK = Math.min(0.1, ct.h / 4);
        const b0 = boxAt(Math.max(0.1, ct.w - 0.12), KICK, Math.max(0.1, ct.d - 0.1), 0, base + KICK / 2, 0, kickM, cg);
        const b1 = boxAt(ct.w - 0.04, ct.h - TT - KICK, ct.d - 0.04, 0, base + KICK + (ct.h - TT - KICK) / 2, 0, bodyM, cg);
        const b2 = boxAt(ct.w, TT, ct.d, 0, base + ct.h - TT / 2, 0, topM, cg);
        outlineOf(b1); outlineOf(b2);
        b0.userData = b1.userData = b2.userData = { counter: ct.id, floor: fk };
        counterPick.push(b0);
        counterPick.push(b1, b2); counterGroups[`${fk}:${ct.id}`] = { g: cg, ct, base };
        const el = document.createElement("span"); el.className = "int-lab"; el.textContent = `${ct.name}, ${Math.round(ct.w * 100)} × ${Math.round(ct.d * 100)} cm`; host.appendChild(el);
        labels.push({ el, p: new THREE.Vector3(c.x, base + ct.h + 0.12, c.z), f: fk, covered: false });
      }
    });

    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, span * 20);
    cam.position.copy(view.current?.pos ?? new THREE.Vector3(-span * 0.85, top + span * 0.75, span * 1.15));
    const ctl = new OrbitControls(cam, R.domElement);
    ctl.target.copy(view.current?.target ?? new THREE.Vector3(0, top * 0.3, 0)); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49; ctl.minDistance = 3; ctl.maxDistance = span * 4;

    const person = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x4f6378, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.1, 6, 14), skin); torso.position.y = 0.72; torso.scale.x = 1.25;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), skin); head.position.y = 1.62;
    torso.castShadow = head.castShadow = true;
    person.add(torso, head); person.visible = false; scene.add(person);
    const personLab = document.createElement("span"); personLab.className = "int-lab"; personLab.textContent = "Person, 1.75 m"; personLab.style.display = "none"; host.appendChild(personLab);
    const placePerson = (at: THREE.Vector3) => { person.position.copy(at); personAt.current = at.clone(); };
    // to start with, a quarter of the way in from the left, clear of counters set in the middle
    placePerson(personAt.current ?? P(X0 + (X1 - X0) * 0.22, cy).setY(bases[0]));
    const resize = () => { const w = host.clientWidth, hh = host.clientHeight; R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    const v = new THREE.Vector3(), dir = new THREE.Vector3();
    let visible = "all", raf = 0, edit = false, roomsMode = false, personMode = false, downAt = [0, 0];
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const aim = (e: PointerEvent) => {
      const rc = R.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
    };
    const snap = (n: number) => Math.round(n * 20) / 20;   // 5 cm steps
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), onPlane = new THREE.Vector3();
    let drag: null | { kind: "counter"; key: string; off: THREE.Vector3; x: number; y: number } | { kind: "edge"; key: string; side: WallSide; bar: THREE.Mesh; to: number; from: number } = null;
    let handles: THREE.Mesh[] = [];
    const down = (e: PointerEvent) => {
      downAt = [e.clientX, e.clientY];
      if (!roomsMode) return;
      aim(e);
      const hit = ray.intersectObjects([...handles, ...counterPick.filter((o) => groups[(o.userData as { floor: string }).floor]?.visible)], false)[0];
      if (!hit) return;
      const u = hit.object.userData as { counter?: string; floor: string; edge?: WallSide; room?: string };
      if (u.edge && u.room) {
        const ra = roomAt[`${u.floor}:${u.room}`];
        floorPlane.constant = -(ra.base + 0.05);
        drag = { kind: "edge", key: `${u.floor}:${u.room}`, side: u.edge, bar: hit.object as THREE.Mesh, to: 0, from: 0 };
        drag.to = drag.from = ra.r.r[{ left: 0, right: 1, top: 2, bottom: 3 }[u.edge]];
      } else if (u.counter) {
        const cg = counterGroups[`${u.floor}:${u.counter}`];
        floorPlane.constant = -cg.base;
        ray.ray.intersectPlane(floorPlane, onPlane);
        drag = { kind: "counter", key: `${u.floor}:${u.counter}`, off: onPlane.clone().sub(cg.g.position), x: cg.ct.x, y: cg.ct.y };
      } else return;
      ctl.enabled = false; R.domElement.style.cursor = "grabbing";
      try { R.domElement.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer tracks */ }
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      aim(e);
      if (!ray.ray.intersectPlane(floorPlane, onPlane)) return;
      if (drag.kind === "counter") {
        const { g: cg, ct } = counterGroups[drag.key];
        const p = onPlane.clone().sub(drag.off);
        drag.x = snap(Math.min(Math.max(0, p.x + cx - X0 - ct.w / 2), X1 - X0 - ct.w));
        drag.y = snap(Math.min(Math.max(0, p.z + cy - Y0 - ct.d / 2), Y1 - Y0 - ct.d));
        const c = P(X0 + drag.x + ct.w / 2, Y0 + drag.y + ct.d / 2); cg.position.set(c.x, 0, c.z);
      } else {
        const horiz = drag.side === "top" || drag.side === "bottom";
        drag.to = snap(horiz ? Math.min(Math.max(onPlane.z + cy, Y0), Y1) : Math.min(Math.max(onPlane.x + cx, X0), X1));
        if (horiz) drag.bar.position.z = drag.to - cy; else drag.bar.position.x = drag.to - cx;
      }
    };
    const up = (e: PointerEvent) => {
      if (drag) {
        const d0 = drag; drag = null; ctl.enabled = true; R.domElement.style.cursor = "pointer";
        const [fk, id] = d0.key.split(":");
        if (d0.kind === "counter") { const ct = counterGroups[d0.key].ct; if (d0.x !== ct.x || d0.y !== ct.y) onCounterMove.current(fk, id, d0.x, d0.y); }
        else if (Math.abs(d0.to - d0.from) > 0.001) onEdge.current(fk, id, d0.side, d0.to);
        return;
      }
      if (!(edit || roomsMode || personMode) || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
      aim(e);
      if (personMode) {
        const ph = ray.intersectObjects(roomPick.filter((o) => groups[(o.userData as { floor: string }).floor]?.visible), false)[0];
        if (ph) placePerson(ph.point.clone().setY(ph.point.y - 0.012));
        return;
      }
      if (roomsMode) {
        const rh = ray.intersectObjects(roomPick.filter((o) => groups[(o.userData as { floor: string }).floor]?.visible), false)[0];
        if (rh) onRoom.current(rh.object.userData.floor, rh.object.userData.room);
        return;
      }
      const hit = ray.intersectObjects(pick.filter((o) => o.parent?.scale.y && o.parent.scale.y > 0.5), false)[0];
      if (!hit) return;
      const { side, floor, id } = hit.object.userData as { side: Side; floor: string; id?: string };
      const x = hit.point.x + cx, y = hit.point.z + cy;
      onWall.current({ side, floor, id, along: side === "top" || side === "bottom" ? x - X0 : y - Y0 });
    };
    R.domElement.addEventListener("pointerdown", down);
    R.domElement.addEventListener("pointerup", up);
    R.domElement.addEventListener("pointermove", move);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      ctl.update();
      // cutaway: walls whose outside faces the camera drop to a low stub
      dir.copy(cam.position).sub(ctl.target).setY(0).normalize();
      for (const w of walls) { const facing = !edit && w.n.dot(dir) > 0.25; const s = facing ? 0.12 : 1; w.g.scale.y += (s - w.g.scale.y) * 0.18; }
      R.render(scene, cam);
      const W = host.clientWidth, H = host.clientHeight;
      for (const o of outside) {
        if (!showLabels.current) { o.el.style.display = "none"; continue; }
        v.copy(o.p).project(cam);
        const on = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
        o.el.style.display = on ? "" : "none";
        if (on) o.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -50%)`;
      }
      if (person.visible) {
        v.copy(person.position).setY(person.position.y + 1.9).project(cam);
        personLab.style.display = v.z < 1 ? "" : "none";
        personLab.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -50%)`;
      } else personLab.style.display = "none";
      for (const l of labels) {
        if (!showLabels.current) { l.el.style.display = "none"; continue; }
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
      setMode(m) { edit = m === "openings"; roomsMode = m === "rooms"; personMode = m === "person"; R.domElement.style.cursor = edit ? "crosshair" : roomsMode || personMode ? "pointer" : ""; },
      person(on) { person.visible = on; },
      select(key) {
        for (const [k, m] of Object.entries(roomMesh)) { const mt = m.material as THREE.MeshStandardMaterial; mt.emissive.set(k === key ? 0xb5652a : 0x000000); mt.emissiveIntensity = k === key ? 0.45 : 0; }
        // a bar on each edge of the chosen room, to drag
        handles.forEach((hd) => { hd.parent?.remove(hd); hd.geometry.dispose(); });
        handles = [];
        const ra = key ? roomAt[key] : null;
        if (!ra) return;
        const [fk, id] = key!.split(":"), [x0, x1, y0, y1] = ra.r.r, hm = new THREE.MeshStandardMaterial({ color: 0xbf6c2d, emissive: 0xbf6c2d, emissiveIntensity: 0.35 });
        const bar = (side: WallSide, len: number, x: number, y: number, along: boolean) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(along ? len : 0.12, 0.08, along ? 0.12 : len), hm);
          const p = P(x, y); m.position.set(p.x, ra.base + 0.05, p.z); m.userData = { edge: side, room: id, floor: fk };
          groups[fk].add(m); handles.push(m);
        };
        bar("top", x1 - x0, (x0 + x1) / 2, y0, true); bar("bottom", x1 - x0, (x0 + x1) / 2, y1, true);
        bar("left", y1 - y0, x0, (y0 + y1) / 2, false); bar("right", y1 - y0, x1, (y0 + y1) / 2, false);
      },
    };
    api.current.show(visible);
    return () => {
      view.current = { pos: cam.position.clone(), target: ctl.target.clone() };
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); env.dispose();
      R.domElement.removeEventListener("pointerdown", down); R.domElement.removeEventListener("pointerup", up); R.domElement.removeEventListener("pointermove", move);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
      // hand the canvas back at once: browsers allow only a handful of live 3D canvases per page, and this one is
      // rebuilt on every edit
      R.dispose(); R.forceContextLoss(); host.replaceChildren(); api.current = null;
    };
    // rebuilt when the openings change; finish choices change through the plan below and repaint on reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floors, outline, levels, ops]);

  useEffect(() => { api.current?.show(show); }, [show, ops, floors]);
  useEffect(() => { api.current?.setMode(panel ?? (personOn ? "person" : "view")); }, [panel, personOn, ops, floors]);
  useEffect(() => { api.current?.person(personOn); }, [personOn, ops, floors]);
  useEffect(() => { api.current?.select(panel === "rooms" && sel ? `${sel.floor}:${sel.id}` : null); }, [panel, sel, ops, floors]);

  return (
    <section className="ihero" aria-label={`3D view inside ${name}. Drag to turn it.`}>
      <div className="ihero-stage" ref={box} />
      <div className="ihero-ui">
        <div>
          <div className="kicker">The space</div>
          <h2>{name}</h2>
          <p>{estimate && source !== "hand" ? estimate : source === "estimated" ? "Traced from the floor plans. The shopfront is an estimate at the entrance: set the real doors, windows and glazing with the button below." : source === "traced" ? "Traced from the floor plans, doors and glazing included. The walls nearest you drop away so you can see in." : "Traced from the floor plans, with doors and glazing as set by the studio. The walls nearest you drop away so you can see in."}</p>
        </div>
        {editing && (
          <div className="ied">
            <div className="seg" role="group" aria-label="What to add">
              {(Object.keys(OPENING_LABEL) as OpeningKind[]).map((k) => <button key={k} type="button" aria-pressed={tool === k} onClick={() => { setTool(k); setWidth(String(DEFAULT_WIDTH[k])); }}>{OPENING_LABEL[k]}</button>)}
              <button type="button" aria-pressed={tool === "remove"} onClick={() => setTool("remove")}>Remove</button>
            </div>
            {tool !== "remove" && <label className="ied-w"><span>Width</span><input value={width} onChange={(e) => setWidth(e.target.value)} inputMode="decimal" aria-label="Width in metres" /> m</label>}
            <p>{tool === "remove" ? "Click a door, window or glazing to remove it." : `Click a wall to add ${OPENING_LABEL[tool].toLowerCase()} there. Walls stay up while you edit; turn the view to reach the far side.`}{saved && <b> {saved}</b>}</p>
            <ul>{ops.map((o) => <li key={o.id}><span>{OPENING_LABEL[o.kind]}, {o.wall} wall{floors.length > 1 ? `, ${plan[o.floor]?.name.replace(/\s+floor$/i, "") ?? o.floor}` : ""}, {o.width.toFixed(1)} m</span><button type="button" className="linkb" onClick={() => change(ops.filter((x) => x !== o))} aria-label={`Remove ${OPENING_LABEL[o.kind]}`}>Remove</button></li>)}</ul>
          </div>
        )}
        {panel === "rooms" && (
          <RoomList plan={plan as Plan} order={floors.map(([k]) => k)} outline={outline} saved={roomsSaved} sel={sel} setSel={setSel} tops={tops}
            onChange={(p) => changeRooms(p)}
            onScale={(w, l) => { const s2 = scalePlan(plan as Plan, ops, outline, w, l); changeRooms(s2.plan, s2.ops); }} />
        )}
        <div className="ihero-bar">
        {editable && <button type="button" className="btn sm" aria-pressed={panel === "rooms"} onClick={() => setPanel((p) => (p === "rooms" ? null : "rooms"))}>{panel === "rooms" ? "Done" : "Rooms"}</button>}
        {editable && <button type="button" className="btn sm" aria-pressed={editing} onClick={() => setPanel((p) => (p === "openings" ? null : "openings"))}>{editing ? "Done" : "Doors and shopfront"}</button>}
        {editable && <button type="button" className="btn sm ghostb" disabled={!canUndo} onClick={undo} title="Undo the last change (Ctrl+Z)">Undo</button>}
        <button type="button" className="btn sm ghostb" aria-pressed={labelsOn} onClick={() => setLabelsOn((v) => !v)}>{labelsOn ? "Hide names" : "Show names"}</button>
        <button type="button" className="btn sm ghostb" aria-pressed={personOn} onClick={() => setPersonOn((v) => !v)} title="A 1.75 m person; click a floor to move them">{personOn ? "Hide the person" : "Person for scale"}</button>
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
