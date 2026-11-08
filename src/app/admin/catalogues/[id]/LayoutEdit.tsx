"use client";
// What one sellable item of a product is (a tile, a mesh sheet, a trim...) and how it is laid, read by Claude or
// from the name; the reviewer corrects it here before the product reaches the marketplace.
import { inferLayout, layoutLabel, normaliseLayout, PATTERN_LABEL, PATTERNS, SHAPE_LABEL, SHAPES, UNIT_LABEL, UNITS, type Layout, type Pattern } from "@/lib/layout";
import type { Mapped } from "@/lib/ingest";

export const layoutOf = (m: Mapped): Layout =>
  m.layout ?? inferLayout({ name: m.name, description: m.description, material: m.material_type, sizes: m.size_options, priceUnit: m.price_unit }).layout;

const cm = (s: [number, number] | null) => (s ? `${s[0]}x${s[1]}` : "");

export default function LayoutEdit({ m, onChange }: { m: Mapped; onChange: (l: Layout) => void }) {
  const l = layoutOf(m);
  const set = (x: Partial<Layout> & Record<string, unknown>) => {
    const next = normaliseLayout({ ...l, ...x, source: "person" }, l);
    // a single piece gets the usual ways of laying its kind when it had none (a sheet becoming a tile, say)
    if (next.unit !== "sheet" && next.unit !== "trim" && !next.laying_patterns.length) next.laying_patterns = inferLayout({ name: m.name, sizes: m.size_options }).layout.laying_patterns.filter(Boolean);
    if (!next.laying_patterns.length && next.unit !== "sheet" && next.unit !== "trim") next.laying_patterns = ["stack"];
    onChange(next);
  };
  const lead: Pattern | "" = l.unit === "sheet" ? l.pattern_on_sheet ?? "stack" : l.laying_patterns[0] ?? "";
  return (
    <details className="lay">
      <summary title={l.source === "person" ? "Set by a reviewer" : l.source === "catalogue" ? "Read from the catalogue" : "Read from the name and sizes"}>
        <small>{layoutLabel(l)}{l.source === "name" ? " (from the name)" : ""}</small>
      </summary>
      <div className="lay-f">
        <label><span>Sold as</span>
          <select value={l.unit} onChange={(e) => set({ unit: e.target.value as Layout["unit"] })}>{UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}</select></label>
        <label><span>Piece shape</span>
          <select value={l.shape} onChange={(e) => set({ shape: e.target.value as Layout["shape"] })}>{SHAPES.map((u) => <option key={u} value={u}>{SHAPE_LABEL[u]}</option>)}</select></label>
        {l.unit === "sheet" && <>
          <label><span>Sheet (cm)</span><input defaultValue={cm(l.item_cm)} placeholder="30x30" onBlur={(e) => e.target.value !== cm(l.item_cm) && set({ item_cm: e.target.value as never, pieces_per_sheet: null })} /></label>
          <label><span>Chip (cm)</span><input defaultValue={cm(l.piece_cm)} placeholder="5x5" onBlur={(e) => e.target.value !== cm(l.piece_cm) && set({ piece_cm: e.target.value as never, pieces_per_sheet: null })} /></label>
        </>}
        {l.unit !== "trim" && <label><span>{l.unit === "sheet" ? "Pattern on the sheet" : "Usually laid"}</span>
          <select value={lead} onChange={(e) => { const p = e.target.value as Pattern; set(l.unit === "sheet" ? { pattern_on_sheet: p } : { laying_patterns: [p, ...l.laying_patterns.filter((x) => x !== p)] }); }}>
            {PATTERNS.map((p) => <option key={p} value={p}>{PATTERN_LABEL[p]}</option>)}
          </select></label>}
        {l.unit === "trim" && <label><span>Trim</span><input defaultValue={l.trim ?? ""} placeholder="bullnose, edge, step…" onBlur={(e) => set({ trim: e.target.value })} /></label>}
        <label className="chk"><span><input type="checkbox" checked={l.handed} onChange={(e) => set({ handed: e.target.checked })} /> Left and right pieces (chevron A and B)</span></label>
      </div>
    </details>
  );
}
