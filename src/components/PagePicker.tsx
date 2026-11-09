"use client";

import { useEffect, useRef, useState } from "react";
import type { PageTags, PageTurns, PdfPlan } from "@/lib/docPages";
import "./pagepicker.css";

// Before Claude reads a long document, the designer sees every page and says which matter and what they are.
// Claude's own pick is ticked to start with; tagging a floor plan with its storey makes the room tracing far surer.
export const TAGS: [string, string][] = [
  ["", "Skip"], ["read", "Read"],
  ["plan:Ground floor", "Ground floor plan"], ["plan:Mezzanine", "Mezzanine plan"], ["plan:First floor", "First floor plan"],
  ["plan:Second floor", "Second floor plan"], ["plan:Third floor", "Third floor plan"], ["plan:Basement", "Basement plan"], ["plan:Roof", "Roof plan"],
  ["site", "Site plan or survey"], ["section", "Section"], ["elevation", "Elevation"], ["ceiling", "Ceiling or power plan"],
  ["finishes", "Finishes or concept board"], ["schedule", "Schedule or list"], ["legal", "Deed, permit or ID"],
];

export default function PagePicker({ name, plan, onDone }: { name: string; plan: PdfPlan; onDone: (tags: PageTags | null, turns?: PageTurns) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tags, setTags] = useState<PageTags>(() => Object.fromEntries(plan.parts.flat().map((p) => [p, plan.sheets[p] ?? "read"])));
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  // pages printed sideways, upside down or mirrored are turned here so Claude reads them the right way up
  const [turns, setTurns] = useState<PageTurns>({});
  const turn = (i: number, f: (t: { rot: number; mirror: boolean }) => { rot: number; mirror: boolean }) => setTurns((m) => ({ ...m, [i]: f(m[i] ?? { rot: 0, mirror: false }) }));
  useEffect(() => { ref.current?.showModal(); }, []);
  // previews render one after another so the first pages appear at once
  useEffect(() => {
    let live = true;
    (async () => { for (let i = 0; i < plan.total && live; i++) { const t = await plan.thumb(i); if (live) setThumbs((m) => ({ ...m, [i]: t })); } })();
    return () => { live = false; };
  }, [plan]);
  const picked = Object.values(tags).filter(Boolean).length;

  return (
    <dialog ref={ref} className="pp" onCancel={(e) => { e.preventDefault(); onDone(null); }} aria-label={`Choose pages of ${name}`}>
      <div className="pp-head">
        <div>
          <h2>Which pages should Claude read?</h2>
          <p>{name}: {plan.total} pages. Claude picked the ones ticked below. Mark floor plans with their storey so the rooms are traced on the right level. Keep concept and material boards: their finishes go onto the finishes plan. If a sheet is printed sideways, upside down or with its writing backwards, turn it with the buttons under it.</p>
        </div>
      </div>
      <ol className="pp-grid">
        {Array.from({ length: plan.total }, (_, i) => (
          <li key={i} className={tags[i] ? "on" : ""}>
            <button type="button" className="pp-thumb" onClick={() => setTags((t) => ({ ...t, [i]: t[i] ? "" : "read" }))} aria-pressed={!!tags[i]} aria-label={`Page ${i + 1}`}>
              {thumbs[i] ? <img src={thumbs[i]} alt="" style={turns[i] ? { transform: `rotate(${turns[i].rot}deg) scaleX(${turns[i].mirror ? -1 : 1})` } : undefined} /> : <span className="pp-wait" />}
              <i>{i + 1}</i>
            </button>
            <div className="pp-turn">
              <button type="button" onClick={() => turn(i, (t) => ({ ...t, rot: (t.rot + 90) % 360 }))} aria-label={`Turn page ${i + 1} a quarter`} title="Turn a quarter">↻</button>
              <button type="button" onClick={() => turn(i, (t) => ({ ...t, rot: (t.rot + 180) % 360 }))} aria-label={`Turn page ${i + 1} upside down`} title="Upside down">⇅</button>
              <button type="button" aria-pressed={!!turns[i]?.mirror} onClick={() => turn(i, (t) => ({ ...t, mirror: !t.mirror }))} aria-label={`Mirror page ${i + 1}`} title="Mirror (text reads backwards)">⇋</button>
            </div>
            <select value={tags[i] ?? ""} onChange={(e) => setTags((t) => ({ ...t, [i]: e.target.value }))} aria-label={`What page ${i + 1} is`}>
              {TAGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </li>
        ))}
      </ol>
      <div className="pp-foot">
        <button type="button" className="btn ghostb" onClick={() => onDone(null)}>Let Claude choose</button>
        <button type="button" className="btn" disabled={!picked} onClick={() => onDone(tags, turns)}>Read {picked} page{picked === 1 ? "" : "s"}</button>
      </div>
    </dialog>
  );
}
