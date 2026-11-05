"use client";

import { useState } from "react";
import type { Box } from "@/lib/openings";
import { BODY_LABEL, COUNTER_BODIES, counterQuantities, newCounter, newRoom, ROOM_TYPES, sideLength, splitRoom, WALL_SIDES, wallsOf, type Counter, type Plan, type PlanRoom, type RoomWall, type RoomWalls, type WallGap } from "@/lib/rooms";

// The rooms Claude traced, for the studio to check: rename, retype, mark walled or open, move and resize, add what
// the drawings don't show (a WC the sheets leave out), remove what doesn't belong, split a space into zones that
// take different floors, and correct the overall size when a drawing was read at the wrong scale. Counters and
// worktops stand in the space with their size, top and body. Changes show in the 3D at once and are saved.
export type TopOption = { id: string; name: string };
type Props = {
  plan: Plan; order: string[]; outline: Box; saved: string; tops: TopOption[];
  sel: { floor: string; id: string } | null; setSel: (s: { floor: string; id: string } | null) => void;
  onChange: (plan: Plan) => void; onScale: (width: number, length: number) => void;
};
const r1 = (n: number) => Math.round(n * 100) / 100;
const TYPE_LABEL: Record<string, string> = { wc: "WC", bath: "Bathroom", cafe: "Café", majlis: "Majlis", void: "Void (open to below)", other: "Other" };
const SIDE_LABEL: Record<string, string> = { top: "Top", bottom: "Bottom", left: "Left", right: "Right" };
const label = (t: string) => TYPE_LABEL[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export default function RoomList({ plan, order, outline, saved, tops, sel, setSel, onChange, onScale }: Props) {
  const W = r1(outline[1] - outline[0]), L = r1(outline[3] - outline[2]);
  const [size, setSize] = useState({ w: String(W), l: String(L) });
  const [cut, setCut] = useState<{ across: boolean; at: string } | null>(null);
  const [openCounter, setOpenCounter] = useState<string | null>(null);
  const edit = (floor: string, id: string, patch: Partial<PlanRoom>) =>
    onChange({ ...plan, [floor]: { ...plan[floor], rooms: plan[floor].rooms.map((r) => (r.id === id ? { ...r, ...patch, ...(patch.name ? { group: patch.name } : {}) } : r)) } });
  const editCounter = (floor: string, id: string, patch: Partial<Counter>) =>
    onChange({ ...plan, [floor]: { ...plan[floor], items: (plan[floor].items ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) } });
  // position and size as people think of them: from the left and top of the unit, width and depth
  const setBox = (floor: string, room: PlanRoom, k: "x" | "y" | "w" | "d", v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return;
    let [x0, x1, y0, y1] = room.r;
    if (k === "x") { const w = x1 - x0; x0 = outline[0] + n; x1 = x0 + w; }
    if (k === "y") { const d = y1 - y0; y0 = outline[2] + n; y1 = y0 + d; }
    if (k === "w" && n >= 0.3) x1 = x0 + n;
    if (k === "d" && n >= 0.3) y1 = y0 + n;
    edit(floor, room.id, { r: [r1(x0), r1(x1), r1(y0), r1(y1)] });
  };
  const num = (v: string, min: number) => { const n = Number(v); return Number.isFinite(n) && n >= min ? r1(n) : null; };
  const setWalls = (floor: string, room: PlanRoom, walls: RoomWalls) => edit(floor, room.id, { walls, enclosed: WALL_SIDES.some((k) => walls[k].on) });

  return (
    <div className="ied rooms">
      <div className="rl-size">
        <b>Overall size</b>
        <p>Read as {W} m wide and {L} m long. If the drawing gives the true size, enter it and every room and opening stretches to match.</p>
        <div>
          <label className="ied-w"><span>Width</span><input value={size.w} onChange={(e) => setSize({ ...size, w: e.target.value })} inputMode="decimal" /> m</label>
          <label className="ied-w"><span>Length</span><input value={size.l} onChange={(e) => setSize({ ...size, l: e.target.value })} inputMode="decimal" /> m</label>
          <button type="button" className="btn sm ghostb" disabled={!(Number(size.w) > 1 && Number(size.l) > 1) || (Number(size.w) === W && Number(size.l) === L)}
            onClick={() => onScale(Number(size.w), Number(size.l))}>Apply</button>
        </div>
      </div>
      {order.map((fk) => (
        <div key={fk} className="rl-floor">
          <div className="rl-head"><b>{plan[fk].name}</b>
            <button type="button" className="linkb" onClick={() => { const r = newRoom(plan[fk], outline); onChange({ ...plan, [fk]: { ...plan[fk], rooms: [...plan[fk].rooms, r] } }); setSel({ floor: fk, id: r.id }); }}>Add a room</button>
          </div>
          <ul>
            {plan[fk].rooms.map((r) => {
              const on = sel?.floor === fk && sel.id === r.id;
              const len = cut?.across ? r.r[1] - r.r[0] : r.r[3] - r.r[2];
              return (
                <li key={r.id} className={on ? "on" : ""}>
                  <button type="button" className="rl-row" onClick={() => { setSel(on ? null : { floor: fk, id: r.id }); setCut(null); }} aria-expanded={on}>
                    <span>{r.name}</span><small>{label(r.type)}{r.enclosed ? ", walled" : ", open"} · {r1(r.r[1] - r.r[0])} × {r1(r.r[3] - r.r[2])} m</small>
                  </button>
                  {on && (
                    <div className="rl-edit">
                      <label className="fld"><span>Name</span><input value={r.name} onChange={(e) => edit(fk, r.id, { name: e.target.value })} /></label>
                      <label className="fld"><span>Type</span><select value={r.type} onChange={(e) => edit(fk, r.id, { type: e.target.value, ...(["wc", "bath", "store", "office", "laundry"].includes(e.target.value) ? { enclosed: true } : {}) })}>{ROOM_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
                      {/* walls side by side: up or not, and as many doors and openings as each needs */}
                      <div className="rl-walls">
                        <div className="rl-head"><b>Walls</b>
                          <span>
                            <button type="button" className="linkb" onClick={() => setWalls(fk, r, Object.fromEntries(WALL_SIDES.map((k) => [k, { on: true, gaps: wallsOf(r, outline)[k].gaps }])) as RoomWalls)}>All round</button>{" · "}
                            <button type="button" className="linkb" onClick={() => setWalls(fk, r, Object.fromEntries(WALL_SIDES.map((k) => [k, { on: false, gaps: [] as WallGap[] }])) as unknown as RoomWalls)}>None</button>
                          </span>
                        </div>
                        {WALL_SIDES.map((k) => {
                          const ws = wallsOf(r, outline), wl = ws[k], len = sideLength(r, k);
                          const put = (next: RoomWall) => setWalls(fk, r, { ...ws, [k]: next });
                          const gap = (i: number, p: Partial<WallGap>) => put({ ...wl, gaps: wl.gaps.map((g, j) => (j === i ? { ...g, ...p } : g)) });
                          const add = (kind: WallGap["kind"]) => {
                            const w = Math.min(kind === "door" ? 0.9 : 1.2, len), last = wl.gaps.reduce((m, g) => Math.max(m, g.at + g.w), 0);
                            const at = wl.gaps.length ? Math.min(len - w, last + 0.3) : (len - w) / 2;
                            put({ on: true, gaps: [...wl.gaps, { at: r1(Math.max(0, at)), w: r1(w), kind }] });
                          };
                          return (
                            <div key={k} className="rl-wall">
                              <div className="rl-wall-h">
                                <span>{SIDE_LABEL[k]}, {r1(len)} m</span>
                                <div className="seg mini" role="group" aria-label={`${SIDE_LABEL[k]} wall`}>
                                  <button type="button" aria-pressed={wl.on} onClick={() => put({ ...wl, on: true })}>Wall</button>
                                  <button type="button" aria-pressed={!wl.on} onClick={() => put({ on: false, gaps: [] })}>No wall</button>
                                </div>
                              </div>
                              {wl.on && wl.gaps.map((g, i) => (
                                <div key={i} className="rl-gap">
                                  <select value={g.kind} onChange={(e) => gap(i, { kind: e.target.value as WallGap["kind"] })} aria-label="Door or opening"><option value="door">Door</option><option value="opening">Opening</option></select>
                                  <label className="ied-w"><span>at</span><input key={`a${g.at}`} defaultValue={g.at} onBlur={(e) => { const n = num(e.target.value, 0); if (n != null) gap(i, { at: Math.min(n, r1(len - 0.3)) }); }} inputMode="decimal" aria-label={`From the ${k === "top" || k === "bottom" ? "left" : "top"} end`} /> m</label>
                                  <label className="ied-w"><span>wide</span><input key={`w${g.w}`} defaultValue={g.w} onBlur={(e) => { const n = num(e.target.value, 0.3); if (n != null) gap(i, { w: Math.min(n, r1(len)) }); }} inputMode="decimal" aria-label="Width" /> m</label>
                                  <button type="button" className="linkb" onClick={() => put({ ...wl, gaps: wl.gaps.filter((_, j) => j !== i) })} aria-label={`Remove this ${g.kind}`}>Remove</button>
                                </div>
                              ))}
                              {wl.on && <div className="rl-gap-add"><button type="button" className="linkb" onClick={() => add("door")}>Add a door</button><button type="button" className="linkb" onClick={() => add("opening")}>Add an opening</button></div>}
                            </div>
                          );
                        })}
                        <p className="rl-q">Top and bottom are measured from their left end, left and right from their top end, as on the plan.</p>
                      </div>
                      <div className="rl-grid">
                        <label className="ied-w"><span>From left</span><input key={`x${r.r[0]}`} defaultValue={r1(r.r[0] - outline[0])} onBlur={(e) => setBox(fk, r, "x", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>From top</span><input key={`y${r.r[2]}`} defaultValue={r1(r.r[2] - outline[2])} onBlur={(e) => setBox(fk, r, "y", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>Width</span><input key={`w${r.r[1] - r.r[0]}`} defaultValue={r1(r.r[1] - r.r[0])} onBlur={(e) => setBox(fk, r, "w", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>Depth</span><input key={`d${r.r[3] - r.r[2]}`} defaultValue={r1(r.r[3] - r.r[2])} onBlur={(e) => setBox(fk, r, "d", e.target.value)} inputMode="decimal" /> m</label>
                      </div>
                      {/* one space, two floors: split it into open zones that each take their own finish */}
                      <div className="rl-split">
                        <span>Split into two zones</span>
                        <button type="button" className="btn sm ghostb" aria-pressed={cut?.across === true} onClick={() => setCut({ across: true, at: String(r1((r.r[1] - r.r[0]) / 2)) })}>Left and right</button>
                        <button type="button" className="btn sm ghostb" aria-pressed={cut?.across === false} onClick={() => setCut({ across: false, at: String(r1((r.r[3] - r.r[2]) / 2)) })}>Front and back</button>
                      </div>
                      {cut && (
                        <div className="rl-split">
                          <label className="ied-w"><span>{cut.across ? "From the left" : "From the top"}</span><input value={cut.at} onChange={(e) => setCut({ ...cut, at: e.target.value })} inputMode="decimal" /> m of {r1(len)}</label>
                          <button type="button" className="btn sm" disabled={!(Number(cut.at) > 0.3 && Number(cut.at) < len - 0.3)}
                            onClick={() => { onChange({ ...plan, [fk]: splitRoom(plan[fk], r.id, cut.across, Number(cut.at)) }); setCut(null); setSel(null); }}>Split</button>
                        </div>
                      )}
                      <button type="button" className="linkb" style={{ color: "var(--wait)" }} disabled={plan[fk].rooms.length < 2}
                        onClick={() => { onChange({ ...plan, [fk]: { ...plan[fk], rooms: plan[fk].rooms.filter((x) => x.id !== r.id) } }); setSel(null); }}>Remove this room</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="rl-head rl-sub"><b>Counters and worktops</b>
            <button type="button" className="linkb" onClick={() => { const c = newCounter(plan[fk], outline); onChange({ ...plan, [fk]: { ...plan[fk], items: [...(plan[fk].items ?? []), c] } }); setOpenCounter(`${fk}:${c.id}`); }}>Add a counter</button>
          </div>
          <ul>
            {(plan[fk].items ?? []).map((c) => {
              const on = openCounter === `${fk}:${c.id}`, q = counterQuantities(c);
              return (
                <li key={c.id} className={on ? "on" : ""}>
                  <button type="button" className="rl-row" onClick={() => setOpenCounter(on ? null : `${fk}:${c.id}`)} aria-expanded={on}>
                    <span>{c.name}</span><small>{Math.round(c.w * 100)} × {Math.round(c.d * 100)} × {Math.round(c.h * 100)} cm · {tops.find((t) => t.id === c.top)?.name ?? "top to choose"}</small>
                  </button>
                  {on && (
                    <div className="rl-edit">
                      <label className="fld"><span>Name</span><input value={c.name} onChange={(e) => editCounter(fk, c.id, { name: e.target.value })} /></label>
                      <div className="rl-grid">
                        <label className="ied-w"><span>From left</span><input key={`cx${c.x}`} defaultValue={c.x} onBlur={(e) => { const n = num(e.target.value, 0); if (n != null) editCounter(fk, c.id, { x: n }); }} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>From top</span><input key={`cy${c.y}`} defaultValue={c.y} onBlur={(e) => { const n = num(e.target.value, 0); if (n != null) editCounter(fk, c.id, { y: n }); }} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>Length</span><input key={`cw${c.w}`} defaultValue={Math.round(c.w * 100)} onBlur={(e) => { const n = num(e.target.value, 20); if (n != null) editCounter(fk, c.id, { w: r1(n / 100) }); }} inputMode="decimal" /> cm</label>
                        <label className="ied-w"><span>Depth</span><input key={`cd${c.d}`} defaultValue={Math.round(c.d * 100)} onBlur={(e) => { const n = num(e.target.value, 20); if (n != null) editCounter(fk, c.id, { d: r1(n / 100) }); }} inputMode="decimal" /> cm</label>
                        <label className="ied-w"><span>Height</span><input key={`ch${c.h}`} defaultValue={Math.round(c.h * 100)} onBlur={(e) => { const n = num(e.target.value, 20); if (n != null) editCounter(fk, c.id, { h: r1(n / 100) }); }} inputMode="decimal" /> cm</label>
                      </div>
                      <label className="fld"><span>Top</span><select value={c.top ?? ""} onChange={(e) => editCounter(fk, c.id, { top: e.target.value || null })}>
                        <option value="">Choose later</option>{tops.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                      <label className="fld"><span>Body</span><select value={c.body} onChange={(e) => editCounter(fk, c.id, { body: e.target.value })}>{COUNTER_BODIES.map((b) => <option key={b} value={b}>{BODY_LABEL[b]}</option>)}</select></label>
                      <p className="rl-q">Worktop {q.top} m² · edges {q.edge} m · body faces {q.body} m²</p>
                      <button type="button" className="btn sm ghostb" style={{ alignSelf: "flex-start" }} onClick={() => editCounter(fk, c.id, { w: c.d, d: c.w })}>Rotate a quarter turn</button>
                      <button type="button" className="linkb" style={{ color: "var(--wait)" }}
                        onClick={() => { onChange({ ...plan, [fk]: { ...plan[fk], items: (plan[fk].items ?? []).filter((x) => x.id !== c.id) } }); setOpenCounter(null); }}>Remove this counter</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p>Click a room in the 3D to open it here, then drag the orange handles on its edges to resize it. Drag a counter to move it. Typed sizes take effect when you leave a box.{saved && <b> {saved}</b>}</p>
    </div>
  );
}
