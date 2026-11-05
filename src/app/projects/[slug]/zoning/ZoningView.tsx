"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ZoningBlock } from "@/app/api/projects/[id]/zoning/route";
import { boxInside, insetPolygon, type Pt } from "@/lib/zoning";
import { CASE_BY_CASE_NOTE, checkAgainst, COMMON_NOTES, countryOf, GROUP_LABEL, groupFor, ruleFor, zoneCode, zoneLabel, type ZoneGroup, type ZoneRule } from "@/lib/zoning";
import { checkWithRegistry } from "@/lib/deedQr";
import "./zoning.css";

type Frame = { x: number; y: number; w: number; d: number; poly: number[][] | null; area: number; from: string };
type Side = "top" | "bottom" | "left" | "right";
type Deed = { id: string; title: string; check: { ok: boolean; at: string | null; deedNo: string | null; parcel: string | null; area: number | null; allMatch: boolean; matches: Record<string, boolean>; error: string | null } | null };
type Props = {
  projectId: string; slug: string; name: string; interior: boolean; buildingType: string | null; frame: Frame; landClass: string | null; deedZone: string | null; parcel: string | null; lockedBy: string | null; deed: Deed | null; country: string;
  saved: { blocks: ZoningBlock[]; road: string; notes?: string } | null; hasPlan: boolean; planFrom: string | null; editable: boolean;
};

// the blocks to drag on: a plot's buildings, water, garden and paving, or a unit's zones, rooms and joinery
type Tray = { g: string; k: string; items: [string, number, number, number?, number?, string?][] }[]; // name, w, d, h, floors, shape
const BUILDINGS: Record<ZoneGroup, Tray[number]["items"]> = {
  residential: [["Main house", 14, 12, 3.5, 2], ["Majlis", 6, 5, 3.8, 1], ["Pool house", 7, 5, 3.5, 1], ["Annex or maid's room", 5, 4, 3, 1], ["Garage or carport", 6, 5.5, 3, 1], ["Store", 2.5, 2, 3, 1], ["Pergola", 4, 4, 2.8, 1, "pergola"]],
  commercial: [["Showroom", 20, 15, 5, 1], ["Shop units", 12, 8, 4.5, 1], ["Offices", 15, 12, 3.5, 3], ["Apartment block", 18, 14, 3.2, 4], ["Restaurant or café", 10, 8, 4.5, 1], ["Car park deck", 20, 15, 3, 2], ["Store", 2.5, 2, 3, 1]],
  industrial: [["Warehouse", 30, 20, 8, 1], ["Workshop", 15, 10, 6, 1], ["Offices", 10, 8, 3.5, 2], ["Worker housing", 12, 8, 3, 2], ["Loading canopy", 10, 5, 6, 1, "pergola"], ["Guard house", 3, 3, 3, 1]],
};
const PLOT_TRAY = (g: ZoneGroup): Tray => ([
  { g: "Buildings", k: "building", items: BUILDINGS[g] },
  { g: "Water", k: "water", items: [["Pool", 9, 4], ["Plunge pool", 3, 3], ["Jacuzzi", 2.4, 2.4]] },
  { g: "Landscape", k: "green", items: [["Lawn", 6, 5], ["Planting bed", 4, 1.2], ["Tree", 3, 3, 0, 1, "tree"], ["Palm", 2.2, 2.2, 0, 1, "palm"]] },
  { g: "Hardscape", k: "hard", items: g === "residential" ? [["Pool deck", 8, 6], ["Path", 6, 1.2], ["Parking", 5.5, 5.5], ["Driveway", 6, 3]] : [["Parking bays", 12.5, 5], ["Service yard", 10, 8], ["Driveway", 6, 3], ["Path", 6, 1.2]] },
  { g: "Other", k: "note", items: [["Label", 3, 1.4]] },
] as Tray).filter((t) => g === "residential" || t.k !== "water");
const UNIT_TRAY: Tray = [
  { g: "Zones", k: "zone", items: [["Front zone", 3, 3.7], ["Back of house", 3, 3.7], ["Waiting area", 2, 2]] },
  { g: "Rooms", k: "building", items: [["Enclosed room", 2.5, 2], ["Store", 1.5, 1.5], ["WC", 1.5, 1.2]] },
  { g: "Joinery", k: "counter", items: [["Counter", 1.6, 0.6, 0.9], ["Worktable", 1.6, 0.5, 0.9], ["Display unit", 1.2, 0.4, 2.1], ["Machine run", 3, 0.8, 1.7]] },
  { g: "Other", k: "note", items: [["Label", 1.6, 0.8]] },
];
const KIND_LABEL: Record<string, string> = { building: "Building", water: "Water", green: "Landscape", hard: "Hardscape", note: "Label", zone: "Zone", counter: "Joinery" };
const COL: Record<string, [string, number]> = { building: ["var(--z-build)", 0xe6dccb], water: ["var(--z-water)", 0x6fa8c7], green: ["var(--z-green)", 0x8fae7d], hard: ["var(--z-hard)", 0xc9c2b6], note: ["transparent", 0], zone: ["var(--z-zone)", 0xd8cdb8], counter: ["var(--z-counter)", 0x8a7a66] };

const r1 = (v: number) => Math.round(v * 10) / 10;
const m2 = (v: number) => `${Math.round(v * 10) / 10} m²`;
let seq = 0;
const newId = () => `b${Date.now().toString(36).slice(-4)}${seq++}`;

// the strip along each side that stays clear: front on the road, rear opposite, sides between
function insets(rule: ZoneRule | null, road: Side, on: boolean) {
  const s = rule && on ? rule.setbacks : { front: 0, side: 0, rear: 0 };
  const opp: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };
  const v: Record<Side, number> = { top: s.side, bottom: s.side, left: s.side, right: s.side };
  v[road] = s.front; v[opp[road]] = s.rear;
  return v;
}

function example(w: number, d: number, inset: Record<Side, number>, road: Side): ZoningBlock[] {
  // a house inside the setbacks away from the road, a pool and lawn behind it, parking by the road
  const ix = inset.left, iy = inset.top, iw = w - inset.left - inset.right, id = d - inset.top - inset.bottom;
  const hw = r1(Math.min(iw * 0.62, 18)), hd = r1(Math.min(id * 0.45, 14));
  const toRoad = road === "bottom" || road === "right";
  const hy = r1(toRoad ? iy : iy + id - hd);
  const b = (kind: string, name: string, x: number, y: number, bw: number, bd: number, h = 0, floors = 1, shape?: string): ZoningBlock => ({ id: newId(), kind, name, x: r1(x), y: r1(y), w: r1(bw), d: r1(bd), h, floors, ...(shape ? { shape } : {}) });
  const py = toRoad ? r1(d - 5.8) : 0.3;
  return [
    b("building", "Main house", ix, hy, hw, hd, 3.5, 2),
    b("water", "Pool", ix + hw + 0.8, hy + 0.6, Math.min(8, Math.max(3, iw - hw - 1.2)), Math.min(4, hd - 1.2)),
    b("green", "Lawn", ix, toRoad ? hy + hd + 0.6 : 0.3, Math.max(3, iw * 0.45), Math.max(2, (toRoad ? d - hd - hy - 6.8 : hy - 1.2))),
    b("hard", "Parking", w - 6, py, 5.5, 5.5),
  ].filter((q) => q.w > 0.5 && q.d > 0.5 && q.x + q.w <= w + 0.01 && q.y + q.d <= d + 0.01);
}

const ROOM_TYPE: [RegExp, string][] = [[/majlis/i, "majlis"], [/kitchen|pantry/i, "kitchen"], [/garage|carport/i, "garage"], [/wc|toilet/i, "wc"], [/bath|shower/i, "bath"], [/store/i, "store"], [/maid|annex/i, "maid"], [/pergola/i, "terrace"], [/office/i, "office"], [/laundry/i, "laundry"], [/showroom|shop|retail/i, "retail"], [/café|cafe|restaurant/i, "cafe"], [/warehouse|workshop/i, "store"]];
const typeOf = (n: string, dflt: string) => ROOM_TYPE.find(([re]) => re.test(n))?.[1] ?? dflt;

export default function ZoningView({ projectId, slug, name, interior, buildingType, frame, landClass, deedZone, parcel, lockedBy, deed, country, saved, hasPlan, planFrom, editable }: Props) {
  const router = useRouter();
  const { w: PW, d: PD } = frame;
  const [blocks, setBlocks] = useState<ZoningBlock[]>(saved?.blocks ?? []);
  const [road, setRoad] = useState<Side>((saved?.road as Side) ?? (interior ? "top" : "bottom"));
  const [notes, setNotes] = useState(saved?.notes ?? "");
  const [zone, setZone] = useState<string>(zoneCode(landClass, country) ?? "");
  const [group, setGroup] = useState<ZoneGroup>(() => groupFor(ruleFor(landClass, country), buildingType));
  const [showSetb, setShowSetb] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const hist = useRef<string[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const C = countryOf(country);
  const rule = interior ? null : ruleFor(zone, country);
  const inset = useMemo(() => insets(rule, road, showSetb), [rule, road, showSetb]);
  // the plot's own outline (a rectangle for a unit or an untraced plot), and the line its setbacks leave
  const outline = useMemo<Pt[]>(() => frame.poly ? frame.poly.map((p) => [p[0] - frame.x, p[1] - frame.y] as Pt) : [[0, 0], [PW, 0], [PW, PD], [0, PD]], [frame, PW, PD]);
  const setbLine = useMemo<Pt[] | null>(() => rule && showSetb && !rule.caseByCase ? insetPolygon(outline, road, rule.setbacks) : null, [outline, rule, road, showSetb]);
  const tray = interior ? UNIT_TRAY : PLOT_TRAY(group);
  const selB = blocks.find((b) => b.id === sel) ?? null;

  const push = () => { hist.current.push(JSON.stringify(blocks)); if (hist.current.length > 80) hist.current.shift(); setCanUndo(true); };
  const change = (next: ZoningBlock[]) => { push(); setBlocks(next); };
  const patch = (id: string, p: Partial<ZoningBlock>, record = true) => { if (record) push(); setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b))); };
  const undo = () => { const h = hist.current.pop(); if (h) setBlocks(JSON.parse(h)); setCanUndo(hist.current.length > 0); };

  // autosave: the blocks, road side and meeting notes, a moment after the last change
  const last = useRef(JSON.stringify({ blocks: saved?.blocks ?? [], road: (saved?.road as Side) ?? (interior ? "top" : "bottom"), notes: saved?.notes ?? "" }));
  useEffect(() => {
    const now = JSON.stringify({ blocks, road, notes });
    if (!editable || now === last.current) return;
    const t = setTimeout(async () => {
      setStatus("Saving…");
      const r = await fetch(`/api/projects/${projectId}/zoning`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ blocks, road, notes }) });
      if (r.ok) last.current = now;
      setStatus(r.ok ? "Saved" : "Couldn't save. Check you're signed in.");
    }, 700);
    return () => clearTimeout(t);
  }, [blocks, road, notes, projectId, editable]);

  async function saveZone(code: string) {
    setZone(code);
    const r = await fetch(`/api/projects/${projectId}/zoning`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ zone: code, country: C.code }) });
    const j = await r.json().catch(() => ({}));
    setStatus(r.ok ? "Zoning class saved to the project" : j.error ?? "Couldn't save the zoning class.");
  }

  // a block dropped from the tray: in the middle of the plot, or where it was let go
  function add(k: string, it: Tray[number]["items"][number], at?: [number, number]) {
    const [n, w, d, h = interior ? 0 : 3, floors = 1, shape] = it;
    const x = r1(Math.max(0, Math.min(PW - w, (at ? at[0] : PW / 2) - w / 2))), y = r1(Math.max(0, Math.min(PD - d, (at ? at[1] : PD / 2) - d / 2)));
    const b: ZoningBlock = { id: newId(), kind: k, name: n, x, y, w, d, h: k === "building" || k === "counter" ? h : 0, floors: k === "building" ? floors : 1, ...(shape ? { shape } : {}) };
    change([...blocks, b]); setSel(b.id);
  }

  // dragging blocks and their corner handle on the plan
  const drag = useRef<{ id: string; mode: "move" | "size"; start: [number, number]; orig: ZoningBlock; moved: boolean } | null>(null);
  const toPlan = (e: { clientX: number; clientY: number }): [number, number] => {
    const s = svg.current!, pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(s.getScreenCTM()!.inverse()); return [p.x, p.y];
  };
  const down = (e: React.PointerEvent, b: ZoningBlock, mode: "move" | "size") => {
    if (!editable) return;
    e.stopPropagation(); (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { id: b.id, mode, start: toPlan(e), orig: { ...b }, moved: false }; setSel(b.id);
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current; if (!g) return;
    const [x, y] = toPlan(e), dx = x - g.start[0], dy = y - g.start[1];
    if (!g.moved) { if (Math.hypot(dx, dy) < 0.1) return; g.moved = true; push(); }
    if (g.mode === "move") patch(g.id, { x: r1(g.orig.x + dx), y: r1(g.orig.y + dy) }, false);
    else patch(g.id, { w: r1(Math.max(0.3, g.orig.w + dx)), d: r1(Math.max(0.3, g.orig.d + dy)) }, false);
  };
  const up = () => { drag.current = null; };

  // what the layout comes to, and what's wrong with it
  const solidKinds = interior ? ["building", "counter"] : ["building", "water"];
  const checks = useMemo(() => {
    const msgs: string[] = [], bad = new Set<string>();
    for (const b of blocks) if (!boxInside(outline, b.x, b.y, b.w, b.d)) { bad.add(b.id); msgs.push(`${b.name} runs past the ${interior ? "walls" : "boundary"}.`); }
    const solid = blocks.filter((b) => solidKinds.includes(b.kind));
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i], c = solid[j], ox = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x), oy = Math.min(a.y + a.d, c.y + c.d) - Math.max(a.y, c.y);
      if (ox > 0.05 && oy > 0.05) { bad.add(a.id); bad.add(c.id); msgs.push(`${a.name} overlaps ${c.name}.`); }
    }
    if (rule && showSetb) for (const b of blocks.filter((q) => q.kind === "building"))
      if (setbLine && !boxInside(setbLine, b.x, b.y, b.w, b.d)) { bad.add(b.id); msgs.push(`${b.name} is inside the ${rule.code} setback.`); }
    const res = checkAgainst(rule, frame.area, blocks.filter((b) => b.kind === "building").map((b) => ({ ...b, floors: b.floors || 1 })));
    return { msgs: [...msgs, ...res.issues], bad, ...res };
  }, [blocks, rule, showSetb, outline, setbLine, frame.area, interior]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = (k: string) => blocks.filter((b) => b.kind === k).reduce((s, b) => s + b.w * b.d, 0);

  async function makePlan() {
    if (hasPlan && planFrom !== "zoning" && !window.confirm(interior ? "This replaces the rooms of the unit with these zones. Doors and the shopfront stay." : "This replaces the rooms read from the drawings with these blocks. Go ahead?")) return;
    setBusy(true);
    const used = new Set<string>();
    const idOf = (n: string) => { const base = n.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "room"; let id = base, i = 2; while (used.has(id)) id = `${base}${i++}`; used.add(id); return id; };
    const R = (b: ZoningBlock): [number, number, number, number] => [r1(frame.x + b.x), r1(frame.x + b.x + b.w), r1(frame.y + b.y), r1(frame.y + b.y + b.d)];
    const room = (b: ZoningBlock, type: string, enclosed: boolean) => ({ r: R(b), id: idOf(b.name), name: b.name, type, enclosed });
    let plan: Record<string, unknown>;
    if (interior) {
      plan = { G: {
        name: "Ground floor", level: "+0.00",
        rooms: blocks.filter((b) => b.kind === "zone" || b.kind === "building").map((b) => room(b, b.kind === "zone" ? "retail" : typeOf(b.name, "other"), b.kind === "building")),
        items: blocks.filter((b) => b.kind === "counter").map((b) => ({ id: idOf(b.name), name: b.name, x: b.x, y: b.y, w: b.w, d: b.d, h: b.h || 0.9, top: null, body: /work|steel|machine/i.test(b.name) ? "stainless" : "laminate" })),
      } };
    } else {
      const out = (b: ZoningBlock) => b.kind === "water" ? "pool" : b.kind === "green" ? "garden" : /park|drive|garage|yard/i.test(b.name) ? "parking" : "terrace";
      const ground = blocks.filter((b) => b.kind !== "note").map((b) => b.kind === "building" ? room(b, typeOf(b.name, "living"), !/pergola|carport/i.test(b.name)) : room(b, out(b), false));
      plan = { G: { name: "Ground floor", level: "+0.00", rooms: ground } };
      const upper = (n: number) => blocks.filter((b) => b.kind === "building" && (b.floors || 1) > n).map((b) => room({ ...b, name: `${b.name}, ${n === 1 ? "first" : "second"} floor` }, typeOf(b.name, "bedroom"), true));
      if (upper(1).length) plan.F = { name: "First floor", level: "+3.50", rooms: upper(1) };
      if (upper(2).length) plan.S = { name: "Second floor", level: "+7.00", rooms: upper(2) };
    }
    const r = await fetch(`/api/projects/${projectId}/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan, from: "zoning" }) });
    setBusy(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); setStatus(j.error ?? "Couldn't make the plan."); return; }
    router.push(`/projects/${slug}`);
  }

  // drawing sizes follow the frame, so a 30 m² unit and a 1,500 m² plot read alike
  const u = Math.min(2, Math.max(0.3, Math.max(PW, PD) / 24)), pad = 1.6 * u;
  const deedCode = zoneCode(deedZone, country);
  return (
    <div className="zn wrap">
      <header className="zn-head">
        <div>
          <div className="kicker">Discovery · {interior ? "space planning" : "zoning"}</div>
          <h1>{name}: {interior ? "zones" : "zoning"} v1</h1>
          <p>Indicative. Blocks agreed with the client after the mood board, checked against {interior ? "the unit's size" : "the plot's zoning class"}, and the starting point for the designer&apos;s first 2Ds. Sized from {frame.from}.</p>
        </div>
        <div className="zn-acts">
          <span className="zn-status" role="status">{status}</span>
          {editable && <button type="button" className="btn" disabled={busy || !blocks.some((b) => b.kind !== "note")} onClick={makePlan}>{busy ? "Making the plan…" : "Make it the starting plan"}</button>}
        </div>
      </header>

      <div className="zn-grid">
        <div className="zn-main">
          <section className="zn-card">
            <div className="zn-bar">
              <b>{interior ? "Unit plan" : "Plot plan"}</b>
              {editable && <>
                <button type="button" className="btn sm ghostb" onClick={undo} disabled={!canUndo}>Undo</button>
                {!interior && <button type="button" className="btn sm ghostb" aria-pressed={showSetb} onClick={() => setShowSetb((v) => !v)}>Setbacks</button>}
                {!interior && group === "residential" && !blocks.length && <button type="button" className="btn sm ghostb" onClick={() => change(example(PW, PD, insets(rule ?? countryOf(country).zones[0], road, true), road))}>Start from an example</button>}
                {blocks.length > 0 && <button type="button" className="btn sm ghostb" onClick={() => { if (window.confirm("Clear every block?")) { change([]); setSel(null); } }}>Clear</button>}
              </>}
              <label className="zn-road">{interior ? "Shopfront or entrance" : "Road side"}
                <select value={road} onChange={(e) => setRoad(e.target.value as Side)} disabled={!editable}>
                  {(["bottom", "top", "left", "right"] as Side[]).map((s) => <option key={s} value={s}>{s === "bottom" ? "Bottom" : s === "top" ? "Top" : s === "left" ? "Left" : "Right"}</option>)}
                </select>
              </label>
            </div>
            <svg ref={svg} className="zn-plan" style={{ "--u": u } as React.CSSProperties} viewBox={`${-pad} ${-pad} ${PW + pad * 2} ${PD + pad * 2}`} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerDown={() => setSel(null)}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const t = e.dataTransfer.getData("text/zn"); if (!t) return; const [gi, ii] = t.split(":").map(Number); add(tray[gi].k, tray[gi].items[ii], toPlan(e)); }}
              role="img" aria-label={`${interior ? "Unit" : "Plot"} ${r1(PW)} by ${r1(PD)} m with ${blocks.length} blocks`}>
              {frame.poly
                ? <polygon className="zn-plot" points={frame.poly.map((p) => `${p[0] - frame.x},${p[1] - frame.y}`).join(" ")} />
                : <rect className="zn-plot" x={0} y={0} width={PW} height={PD} />}
              {setbLine && <polygon className="zn-setb" points={setbLine.map((p) => p.join(",")).join(" ")} />}
              {/* the road or shopfront side */}
              {(() => { const o = 0.5 * u, L = { top: [0, -o, PW, -o], bottom: [0, PD + o, PW, PD + o], left: [-o, 0, -o, PD], right: [PW + o, 0, PW + o, PD] }[road];
                const mid = [(L[0] + L[2]) / 2, (L[1] + L[3]) / 2];
                return <g><line className="zn-roadl" x1={L[0]} y1={L[1]} x2={L[2]} y2={L[3]} /><text className="zn-t sm" x={mid[0]} y={mid[1] + (road === "top" ? -0.35 : road === "bottom" ? 0.75 : 0.2) * u} textAnchor="middle">{interior ? "Shopfront" : "Road"}</text></g>; })()}
              <text className="zn-t sm" x={PW / 2} y={road === "top" ? PD + pad - 0.4 * u : -pad + 0.6 * u} textAnchor="middle">{r1(PW)} m</text>
              <text className="zn-t sm" x={(road === "left" ? PW + pad - 0.5 * u : -pad + 0.5 * u)} y={PD / 2} textAnchor="middle" transform={`rotate(-90 ${road === "left" ? PW + pad - 0.5 * u : -pad + 0.5 * u} ${PD / 2})`}>{r1(PD)} m</text>
              {[...blocks].sort((a, b) => ["green", "hard", "zone", "water", "building", "counter", "note"].indexOf(a.kind) - ["green", "hard", "zone", "water", "building", "counter", "note"].indexOf(b.kind)).map((b) => {
                const on = b.id === sel, fs = Math.max(0.28 * u, Math.min(0.55 * u, Math.min(b.w, b.d) / 4));
                return (
                  <g key={b.id} className={`zn-b k-${b.kind}${on ? " on" : ""}${checks.bad.has(b.id) ? " bad" : ""}`} onPointerDown={(e) => down(e, b, "move")}>
                    {b.shape === "tree" || b.shape === "palm"
                      ? <ellipse cx={b.x + b.w / 2} cy={b.y + b.d / 2} rx={b.w / 2} ry={b.d / 2} style={{ fill: COL[b.kind][0] }} />
                      : <rect x={b.x} y={b.y} width={b.w} height={b.d} rx={b.kind === "water" ? 0.3 : 0.05} style={{ fill: COL[b.kind][0] }} strokeDasharray={b.shape === "pergola" || b.kind === "zone" ? "0.25 0.18" : undefined} />}
                    <text className="zn-t b" x={b.x + b.w / 2} y={b.y + b.d / 2 - (b.kind === "note" ? 0 : fs * 0.3)} textAnchor="middle" style={{ fontSize: fs }}>{b.name}</text>
                    {b.kind !== "note" && <text className="zn-t" x={b.x + b.w / 2} y={b.y + b.d / 2 + fs * 0.9} textAnchor="middle" style={{ fontSize: fs * 0.8 }}>{r1(b.w)} × {r1(b.d)}{b.kind === "building" && (b.floors || 1) > 1 ? ` · ${b.floors} floors` : ""}</text>}
                    {on && editable && <rect className="zn-h" x={b.x + b.w - 0.25 * u} y={b.y + b.d - 0.25 * u} width={0.5 * u} height={0.5 * u} onPointerDown={(e) => down(e, b, "size")} />}
                  </g>
                );
              })}
            </svg>
            {checks.msgs.length > 0 && <ul className="zn-warn">{checks.msgs.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          </section>
          <Massing3D frame={frame} outline={outline} blocks={blocks} setb={setbLine} interior={interior} road={road} />
        </div>

        <aside className="zn-side">
          {!interior && (
            <section className="zn-card">
              <h2>Zoning class</h2>
              {lockedBy && rule ? (
                <div className="zn-lock">
                  <b>{zoneLabel(rule)}</b>
                  <span>Locked: read from {lockedBy}. It changes only if a newer deed, permit or UPDA zoning page is uploaded.</span>
                </div>
              ) : <>
              <div className="seg mini zn-groups" role="group" aria-label="Kind of zone">
                {(Object.keys(GROUP_LABEL) as ZoneGroup[]).map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{g === "industrial" ? "Industrial" : g === "commercial" ? "Commercial" : "Residential"}</button>)}
              </div>
              <label className="fld"><span>{C.name}, {GROUP_LABEL[group].toLowerCase()}</span>
                <select value={zone} onChange={(e) => saveZone(e.target.value)} disabled={!editable}>
                  <option value="">Not known yet</option>
                  {rule && rule.group !== group && <option value={rule.code}>{zoneLabel(rule)}</option>}
                  {C.zones.filter((z) => z.group === group).map((z) => <option key={z.code} value={z.code}>{zoneLabel(z)}</option>)}
                </select>
              </label>
              </>}
              {deed && <DeedCheck deed={deed} onDone={() => router.refresh()} />}
              {C.code === "BH" && parcel && <a className="zn-hint zn-link" href={`https://www.upda.gov.bh/en/Parcel_Search.aspx?parcel=${encodeURIComponent(parcel.replace(/\D/g, ""))}`} target="_blank" rel="noopener noreferrer">Check parcel {parcel} on the UPDA parcel search ↗</a>}
              {deedZone && !lockedBy && <p className="zn-hint">{deedCode && deedCode !== zone ? <b>The title deed reads {deedZone}. </b> : "From the title deed: "}{!deedCode || deedCode === zone ? deedZone : "Check which is right."}</p>}
              {!deedZone && !zone && <p className="zn-hint">Upload the title deed and Claude reads the class and locks it. Until then, pick it here{parcel ? " from the UPDA parcel search" : ""}.</p>}
              {rule?.caseByCase && <p className="zn-hint"><b>{CASE_BY_CASE_NOTE}</b></p>}
              {rule && !rule.caseByCase && (
                <dl className="zn-rule">
                  <dt>Allows</dt><dd>{rule.uses}</dd>
                  <dt>All floors</dt><dd>{rule.totalPct}% of the plot ({m2(frame.area * rule.totalPct / 100)})</dd>
                  <dt>Any one floor</dt><dd>{rule.floorPct}% ({m2(frame.area * rule.floorPct / 100)})</dd>
                  <dt>Floors, height</dt><dd>{rule.floors ? `${rule.floors} floors` : "No fixed number of floors"}, {rule.height ? `${rule.height} m` : "height set with the authority"}</dd>
                  <dt>Setbacks</dt><dd>{[["front", rule.setbacks.front], ["sides", rule.setbacks.side], ["rear", rule.setbacks.rear]].map(([k, v]) => `${k} ${v ? `${v} m` : "on the boundary"}`).join(", ")}</dd>
                  {rule.minPlot && <><dt>Smallest plot</dt><dd>{rule.minPlot} m²</dd></>}
                  {rule.greenPct && <><dt>Kept open</dt><dd>{rule.greenPct}% for planting, paving and paths</dd></>}
                </dl>
              )}
              {rule && <ul className="zn-notes">{[...(rule.notes ?? []), ...(rule.group === "residential" ? COMMON_NOTES : [])].map((n) => <li key={n}>{n}</li>)}</ul>}
              <p className="zn-hint">Indicative, from {C.source}. The {C.authority} map for the plot has the final word: confirm before the 2Ds.</p>
            </section>
          )}

          {editable && (
            <section className="zn-card">
              <h2>Blocks</h2>
              <p className="zn-hint">Drag onto the {interior ? "unit" : "plot"}, or tap to drop in the middle.</p>
              {tray.map((g, gi) => (
                <div key={g.g} className="zn-tray">
                  <span>{g.g}</span>
                  <div>{g.items.map((it, ii) => (
                    <button key={it[0]} type="button" draggable onDragStart={(e) => e.dataTransfer.setData("text/zn", `${gi}:${ii}`)} onClick={() => add(g.k, it)}>
                      <i style={{ background: COL[g.k][0] }} />{it[0]}
                    </button>
                  ))}</div>
                </div>
              ))}
            </section>
          )}

          {selB && (
            <section className="zn-card">
              <h2>{KIND_LABEL[selB.kind]}</h2>
              <label className="fld"><span>Name</span><input value={selB.name} disabled={!editable} onChange={(e) => patch(selB.id, { name: e.target.value }, false)} onFocus={push} /></label>
              <div className="zn-dims">
                {([["w", "Width m"], ["d", "Depth m"], ...(selB.kind === "building" || selB.kind === "counter" ? [["h", selB.kind === "building" ? "Floor height m" : "Height m"]] : [])] as [keyof ZoningBlock, string][]).map(([k, l]) => (
                  <label key={k} className="fld"><span>{l}</span><input type="number" step={0.1} min={0.3} value={selB[k] as number} disabled={!editable} onFocus={push} onChange={(e) => patch(selB.id, { [k]: r1(Math.max(k === "h" ? 0 : 0.3, Number(e.target.value) || 0)) }, false)} /></label>
                ))}
                {selB.kind === "building" && !interior && <label className="fld"><span>Floors</span><input type="number" min={1} max={6} value={selB.floors || 1} disabled={!editable} onFocus={push} onChange={(e) => patch(selB.id, { floors: Math.max(1, Math.min(6, Math.round(Number(e.target.value) || 1))) }, false)} /></label>}
              </div>
              <p className="zn-hint">{m2(selB.w * selB.d)}{selB.kind === "building" && (selB.floors || 1) > 1 ? `, ${m2(selB.w * selB.d * selB.floors)} over ${selB.floors} floors` : ""}. From the {interior ? "left wall" : "left"} {r1(selB.x)} m, from the {interior ? "top wall" : "top"} {r1(selB.y)} m.</p>
              {editable && <div className="zn-row">
                <button type="button" className="btn sm ghostb" onClick={() => patch(selB.id, { w: selB.d, d: selB.w })}>Rotate</button>
                <button type="button" className="btn sm ghostb" onClick={() => { const c = { ...selB, id: newId(), x: r1(selB.x + 0.5), y: r1(selB.y + 0.5) }; change([...blocks, c]); setSel(c.id); }}>Duplicate</button>
                <button type="button" className="btn sm ghostb" onClick={() => { change(blocks.filter((b) => b.id !== selB.id)); setSel(null); }}>Remove</button>
              </div>}
            </section>
          )}

          <section className="zn-card">
            <h2>Areas</h2>
            <dl className="zn-rule">
              <dt>{interior ? "Unit" : "Plot"}</dt><dd>{m2(frame.area)}</dd>
              {interior ? <>
                <dt>Zones</dt><dd>{m2(sum("zone"))}</dd>
                <dt>Rooms</dt><dd>{m2(sum("building"))}</dd>
                <dt>Joinery</dt><dd>{m2(sum("counter"))}, {blocks.filter((b) => b.kind === "counter").reduce((s, b) => s + b.w, 0).toFixed(1)} m run</dd>
                <dt>Clear floor</dt><dd>{m2(Math.max(0, frame.area - sum("building") - sum("counter")))} ({Math.round(Math.max(0, frame.area - sum("building") - sum("counter")) / frame.area * 100)}%)</dd>
              </> : <>
                <dt>Ground floor</dt><dd className={rule && checks.coverPct > rule.floorPct ? "over" : ""}>{m2(checks.footprint)}, {Math.round(checks.coverPct)}%{rule && !rule.caseByCase ? ` of ${rule.floorPct}%` : ""}</dd>
                <dt>All floors</dt><dd className={rule && checks.totalPct > rule.totalPct ? "over" : ""}>{m2(checks.gfa)}, {Math.round(checks.totalPct)}%{rule && !rule.caseByCase ? ` of ${rule.totalPct}%` : ""}</dd>
                {rule && !rule.caseByCase && <><dt>Still to build</dt><dd>{m2(Math.max(0, frame.area * rule.totalPct / 100 - checks.gfa))}</dd></>}
                <dt>Garden</dt><dd>{m2(sum("green"))}</dd>
                <dt>Water</dt><dd>{m2(sum("water"))}</dd>
                <dt>Paving</dt><dd>{m2(sum("hard"))}</dd>
              </>}
            </dl>
          </section>

          <section className="zn-card">
            <h2>Meeting notes</h2>
            <textarea className="zn-notesbox" rows={4} value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} placeholder="What the client asked for, what they let go of, what to check before the 2Ds" />
          </section>
        </aside>
      </div>
    </div>
  );
}

// the title deed checked against the land registry through its QR code: the result, or a button to run it
function DeedCheck({ deed, onDone }: { deed: Deed; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const c = deed.check;
  const when = c?.at ? new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
  const differ = c?.ok && !c.allMatch ? [c.matches.deedNo === false && "deed number", c.matches.parcel === false && "parcel", c.matches.area === false && "area"].filter(Boolean).join(", ") : "";
  return (
    <div className={`zn-deed${c?.ok ? (c.allMatch ? " ok" : " warn") : ""}`}>
      {c?.ok
        ? <span>{c.allMatch ? "✓ Matches the land registry" : "Checked with the land registry"}: deed {c.deedNo}, parcel {c.parcel}, {c.area} m²{when ? `, on ${when}` : ""}.{differ ? ` The ${differ} read from the scan differ; the registry's are used.` : ""}</span>
        : <span>{c?.error ? `${deed.title}: ${c.error}` : `${deed.title} hasn't been checked with the land registry.`}</span>}
      {(!c?.ok || !c.allMatch) && <button type="button" className="btn sm ghostb" disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        const r = await checkWithRegistry(deed.id).catch(() => ({ ok: false, error: "The check didn't finish." }));
        setBusy(false);
        if (r.ok) onDone(); else setErr(r.error ?? "The check didn't finish.");
      }}>{busy ? "Reading the QR code…" : c ? "Check again" : "Check with the land registry"}</button>}
      {err && <span className="zn-err">{err}</span>}
    </div>
  );
}

// the blocks as volumes on the plot: buildings to their full height, water, lawn and paving as thin slabs
function Massing3D({ frame, outline, blocks, setb, interior, road }: { frame: Frame; outline: Pt[]; blocks: ZoningBlock[]; setb: Pt[] | null; interior: boolean; road: Side }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ draw(b: ZoningBlock[], line: Pt[] | null): void; view(v: "corner" | "road" | "top"): void } | null>(null);
  const [gl, setGl] = useState(true);
  const { w: PW, d: PD } = frame;

  useEffect(() => {
    const el = host.current!;
    let R: THREE.WebGLRenderer;
    try { R = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { queueMicrotask(() => setGl(false)); return; }
    R.setPixelRatio(Math.min(2, window.devicePixelRatio)); R.shadowMap.enabled = true; el.appendChild(R.domElement);
    const scene = new THREE.Scene(), span = Math.max(PW, PD);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, span * 20);
    const ctl = new OrbitControls(cam, R.domElement); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2.05;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8270, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(span * 0.6, span, span * 0.4); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span }); sun.shadow.mapSize.set(2048, 2048); scene.add(sun);
    const P = (x: number, y: number) => new THREE.Vector3(x - PW / 2, 0, y - PD / 2);
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x - PW / 2, y - PD / 2)));
    const ground = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: interior ? 0xe8e2d8 : 0xd9d1bf, roughness: 1 }));
    ground.rotation.x = Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    if (interior) {
      // the unit's walls, low so the layout stays in view
      const wm = new THREE.MeshStandardMaterial({ color: 0xf1ece4 });
      for (const [w, d, x, z] of [[PW, 0.15, 0, -PD / 2], [PW, 0.15, 0, PD / 2], [0.15, PD, -PW / 2, 0], [0.15, PD, PW / 2, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), wm); m.position.set(x, 0.6, z); scene.add(m); }
    }
    const dyn = new THREE.Group(); scene.add(dyn);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let raf = 0; const tick = () => { ctl.update(); R.render(scene, cam); raf = requestAnimationFrame(tick); }; tick();
    const views = {
      corner: () => cam.position.set(-span * 0.9, span * 0.8, span * 1.0),
      road: () => { const v = { bottom: [0, span * 0.35, span * 1.3], top: [0, span * 0.35, -span * 1.3], left: [-span * 1.3, span * 0.35, 0], right: [span * 1.3, span * 0.35, 0] }[road]; cam.position.set(v[0], v[1], v[2]); },
      top: () => cam.position.set(0, span * 1.6, 0.01),
    };
    api.current = {
      view(v) { views[v](); ctl.target.set(0, 0, 0); ctl.update(); },
      draw(bs, line) {
        dyn.children.slice().forEach((c) => { dyn.remove(c); (c as THREE.Mesh).geometry?.dispose(); });
        if (line) {
          const pts = [...line, line[0]].map(([x, y]) => P(x, y).setY(0.03));
          dyn.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xa86b3c, dashSize: 0.4, gapSize: 0.25 })).computeLineDistances());
        }
        for (const b of bs) {
          if (b.kind === "note") continue;
          const c = P(b.x + b.w / 2, b.y + b.d / 2), col = COL[b.kind][1];
          if (b.shape === "tree" || b.shape === "palm") {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, b.shape === "palm" ? 5 : 2.5), new THREE.MeshStandardMaterial({ color: 0x7a6248 }));
            trunk.position.set(c.x, b.shape === "palm" ? 2.5 : 1.25, c.z); trunk.castShadow = true; dyn.add(trunk);
            const crown = new THREE.Mesh(new THREE.SphereGeometry(Math.min(b.w, b.d) / 2, 14, 10), new THREE.MeshStandardMaterial({ color: 0x6f9460, roughness: 0.9 }));
            crown.position.set(c.x, b.shape === "palm" ? 5 : 3, c.z); crown.scale.y = b.shape === "palm" ? 0.45 : 0.85; crown.castShadow = true; dyn.add(crown);
            continue;
          }
          // a room in a unit is drawn to door height; a building to its floors; slabs for the rest
          const tall = b.kind === "building" ? (interior ? 2.6 : Math.max(0.3, (b.h || 3) * (b.floors || 1))) : b.kind === "counter" ? b.h || 0.9 : b.kind === "water" ? 0.06 : 0.04;
          const m = new THREE.MeshStandardMaterial({ color: col, roughness: b.kind === "water" ? 0.15 : 0.85, metalness: b.kind === "water" ? 0.1 : 0, transparent: b.shape === "pergola" || (interior && b.kind === "building"), opacity: b.shape === "pergola" ? 0.55 : interior && b.kind === "building" ? 0.7 : 1 });
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, tall, b.d), m);
          mesh.position.set(c.x, tall / 2 + (b.kind === "water" ? -0.02 : 0), c.z); mesh.castShadow = tall > 0.3; mesh.receiveShadow = true; dyn.add(mesh);
          if (b.kind === "building" && !interior) for (let f = 1; f < (b.floors || 1); f++) {
            const band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.04, 0.06, b.d + 0.04), new THREE.MeshStandardMaterial({ color: 0xb8ab95 }));
            band.position.set(c.x, (b.h || 3) * f, c.z); dyn.add(band);
          }
        }
      },
    };
    views.corner(); ctl.update();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); R.dispose(); R.domElement.remove(); api.current = null; };
  }, [PW, PD, interior, road, outline]);
  useEffect(() => { api.current?.draw(blocks, setb); }, [blocks, setb, road, outline]);

  return (
    <section className="zn-card">
      <div className="zn-bar">
        <b>3D massing</b>
        {(["corner", "road", "top"] as const).map((v) => <button key={v} type="button" className="btn sm ghostb" onClick={() => api.current?.view(v)}>{v === "corner" ? "Corner" : v === "road" ? (interior ? "From the shopfront" : "From the road") : "Top"}</button>)}
      </div>
      <div ref={host} className="zn-3d">{!gl && <p className="zn-hint">The 3D needs WebGL, which this browser has turned off. The plan and the numbers still work.</p>}</div>
    </section>
  );
}
