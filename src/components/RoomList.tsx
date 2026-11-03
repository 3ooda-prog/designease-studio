"use client";

import { useState } from "react";
import type { Box } from "@/lib/openings";
import { newRoom, ROOM_TYPES, type Plan, type PlanRoom } from "@/lib/rooms";

// The rooms Claude traced, for the studio to check: rename, retype, mark walled or open, move and resize, add what
// the drawings don't show (a WC the sheets leave out), remove what doesn't belong, and correct the overall size when
// a drawing was read at the wrong scale. Changes show in the 3D at once and are saved to the project.
type Props = {
  plan: Plan; order: string[]; outline: Box; saved: string;
  sel: { floor: string; id: string } | null; setSel: (s: { floor: string; id: string } | null) => void;
  onChange: (plan: Plan) => void; onScale: (width: number, length: number) => void;
};
const r1 = (n: number) => Math.round(n * 100) / 100;
const TYPE_LABEL: Record<string, string> = { wc: "WC", bath: "Bathroom", cafe: "Café", majlis: "Majlis", void: "Void (open to below)", other: "Other" };
const label = (t: string) => TYPE_LABEL[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export default function RoomList({ plan, order, outline, saved, sel, setSel, onChange, onScale }: Props) {
  const W = r1(outline[1] - outline[0]), L = r1(outline[3] - outline[2]);
  const [size, setSize] = useState({ w: String(W), l: String(L) });
  const edit = (floor: string, id: string, patch: Partial<PlanRoom>) =>
    onChange({ ...plan, [floor]: { ...plan[floor], rooms: plan[floor].rooms.map((r) => (r.id === id ? { ...r, ...patch, ...(patch.name ? { group: patch.name } : {}) } : r)) } });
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
              return (
                <li key={r.id} className={on ? "on" : ""}>
                  <button type="button" className="rl-row" onClick={() => setSel(on ? null : { floor: fk, id: r.id })} aria-expanded={on}>
                    <span>{r.name}</span><small>{label(r.type)}{r.enclosed ? ", walled" : ""} · {r1(r.r[1] - r.r[0])} × {r1(r.r[3] - r.r[2])} m</small>
                  </button>
                  {on && (
                    <div className="rl-edit">
                      <label className="fld"><span>Name</span><input value={r.name} onChange={(e) => edit(fk, r.id, { name: e.target.value })} /></label>
                      <label className="fld"><span>Type</span><select value={r.type} onChange={(e) => edit(fk, r.id, { type: e.target.value, ...(["wc", "bath", "store", "office", "laundry"].includes(e.target.value) ? { enclosed: true } : {}) })}>{ROOM_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
                      <label className="rl-check"><input type="checkbox" checked={!!r.enclosed} onChange={(e) => edit(fk, r.id, { enclosed: e.target.checked })} /> Walled room with a door (untick for an open zone)</label>
                      <div className="rl-grid">
                        <label className="ied-w"><span>From left</span><input key={`x${r.r[0]}`} defaultValue={r1(r.r[0] - outline[0])} onBlur={(e) => setBox(fk, r, "x", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>From top</span><input key={`y${r.r[2]}`} defaultValue={r1(r.r[2] - outline[2])} onBlur={(e) => setBox(fk, r, "y", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>Width</span><input key={`w${r.r[1] - r.r[0]}`} defaultValue={r1(r.r[1] - r.r[0])} onBlur={(e) => setBox(fk, r, "w", e.target.value)} inputMode="decimal" /> m</label>
                        <label className="ied-w"><span>Depth</span><input key={`d${r.r[3] - r.r[2]}`} defaultValue={r1(r.r[3] - r.r[2])} onBlur={(e) => setBox(fk, r, "d", e.target.value)} inputMode="decimal" /> m</label>
                      </div>
                      <button type="button" className="linkb" style={{ color: "var(--wait)" }} disabled={plan[fk].rooms.length < 2}
                        onClick={() => { onChange({ ...plan, [fk]: { ...plan[fk], rooms: plan[fk].rooms.filter((x) => x.id !== r.id) } }); setSel(null); }}>Remove this room</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p>Click a room in the 3D to open it here. Sizes take effect when you leave a box.{saved && <b> {saved}</b>}</p>
    </div>
  );
}
