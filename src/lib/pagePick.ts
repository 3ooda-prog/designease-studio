// Which pages of a project document are worth reading, grouped into small parts. Shared by the browser (which
// renders the chosen pages as pictures) and the server fallback. Page 1 (cover, title block) always counts, then the
// pages whose text mentions the plot, zoning, levels, permits or rooms, so floor plans get read. A design pack
// (concept boards and material call-outs) is read page by page, as each page can carry a room's finishes. A drawing
// set is read by its sheet titles: every storey's plan, the roof plan, the elevations, sections and the site plan.
export const PAGES_PER_PART = 2;
const MAX_PAGES = 8;
const KEYWORDS = /site plan|location|plot|parcel|block|road|setback|boundary|survey|zone|zoning|level|elevation|section|ffl|permit|benayat|owner|deed|built.?up|storey|floor plan|ground floor|first floor|mezzanine|ceiling plan|title|space|room|bedroom|kitchen|bath|toilet|majlis|living|dining|lobby|stair|reception|store|office|cafe|scale/gi;

const MATERIALS = /concept direction|mood ?board|tile|porcelain|ceramic|marble|travertine|stone|wallpaper|cladding|paint|veneer|worktop|#[A-Z]{2}\d{4}\//gi;
const MAX_DESIGN_PAGES = 30, DESIGN_PER_PART = 3;

export function choosePages(texts: string[] | null, total: number, small: boolean): number[][] {
  if (small && total <= PAGES_PER_PART * 2) return [[...Array(total).keys()]];
  let pages: number[];
  const design = texts ? texts.filter((t) => (t.match(MATERIALS) ?? []).length >= 2).length : 0;
  if (texts && design >= 2 && design >= texts.length / 6) {
    const all = [...Array(Math.min(total, MAX_DESIGN_PAGES)).keys()];
    const parts: number[][] = [];
    for (let i = 0; i < all.length; i += DESIGN_PER_PART) parts.push(all.slice(i, i + DESIGN_PER_PART));
    return parts;
  }
  if (texts && texts.some((t) => t.trim())) {
    // a drawing set is read sheet by sheet: the plans of every storey, the roof, the elevations, a section, the site
    const sheets = drawingSheets(texts);
    if (Object.keys(sheets).length >= 3) return partsOf(sheets);
    // a divider page with a lone heading scores low next to the drawing it introduces
    const score = texts.map((s, i) => ({ i, s: (s.match(KEYWORDS) ?? []).length + (s.length > 200 ? 1 : 0) }));
    pages = [0, ...score.filter((x) => x.i > 0 && x.s > 1).sort((a, b) => b.s - a.s).map((x) => x.i)].slice(0, MAX_PAGES).sort((a, b) => a - b);
    if (pages.length < 3) pages = [...new Set([...pages, 1, 2, 3].filter((i) => i < total))].slice(0, MAX_PAGES).sort((a, b) => a - b);
  } else pages = [...Array(Math.min(total, 4)).keys()];
  const parts: number[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_PART) parts.push(pages.slice(i, i + PAGES_PER_PART));
  return parts;
}

// ---- drawing sets: which sheet is which, from the words printed on it ----

const MAX_SHEETS = 18;
// sheets that look like plans but don't show rooms for the model: ceilings, services, structure
const SERVICES = /ceiling|\brcp\b|reflected|lighting|light fitting|power|electrical|socket|switch|hvac|a\.?c\.? layout|duct|drainage|plumbing|water supply|fire alarm|sprinkler|foundation|footing|column layout|beam|slab|reinforcement|rebar|structural/gi;
const ROOMS = /bedroom|majlis|living|dining|kitchen|bath|toilet|w\.?c\b|lobby|stair|garage|maid|store|dress/gi;
const STOREYS: [string, RegExp][] = [
  ["Basement", /basement\s*(floor\s*)?plan/i],
  ["Ground floor", /ground\s*floor\s*(layout\s*)?plan|\bg\.?f\.?\s*plan/i],
  ["Mezzanine", /mezzanine\s*(floor\s*)?plan/i],
  ["First floor", /(first|1st)\s*floor\s*(layout\s*)?plan/i],
  ["Second floor", /(second|2nd)\s*floor\s*(layout\s*)?plan/i],
  ["Third floor", /(third|3rd)\s*floor\s*(layout\s*)?plan/i],
  ["Roof", /(upper\s*)?roof\s*(floor\s*)?plan/i],
];
const SITE = /site\s*plan|location\s*plan|plot\s*plan|setting\s*out|layout\s*of\s*plot/i;
const ELEVATION = /\belevation\b/i;
const INTERIOR_ELEVATION = /wall\s*elevation|cabinet|joinery|vanity|wardrobe|closet|shelf|kitchen\s*elevation|detail/i;
const SECTION = /\bsection\s*[a-z0-9]{1,2}\s*-\s*[a-z0-9]{1,2}\b|\bsections?\b/i;
const FACING = /\b(front|rear|back|left|right|north|south|east|west)\b/i;

/** The sheets of a drawing set worth reading for the model, each with what it is: "site", "plan:<storey>",
 *  "elevation", "section", and page 1 for the title block. Empty when the pages don't read as a drawing set. */
export function drawingSheets(texts: string[]): Record<number, string> {
  type Cand = { i: number; kind: string; score: number };
  const cands: Cand[] = [];
  texts.forEach((raw, i) => {
    const t = raw.replace(/\s+/g, " ");
    if (!t.trim()) return;
    const services = (t.match(SERVICES) ?? []).length, rooms = (t.match(ROOMS) ?? []).length;
    const weight = Math.min(rooms, 20) + (t.length > 200 ? 1 : 0);
    // a floor plan names its storey and shows rooms; a services or structure sheet of the same storey is left out
    for (const [name, re] of STOREYS) if (re.test(t) && services < 3 && (rooms >= 2 || name === "Roof")) cands.push({ i, kind: `plan:${name}`, score: 10 + weight - services * 2 });
    if (SITE.test(t)) cands.push({ i, kind: "site", score: 8 + (t.match(/boundary|setback|road|plot|parcel/gi) ?? []).length });
    if (ELEVATION.test(t) && !INTERIOR_ELEVATION.test(t)) {
      const facing = (t.match(FACING)?.[1] ?? "").toLowerCase();
      cands.push({ i, kind: `elevation:${facing}`, score: 6 + (t.match(ELEVATION) ?? []).length + (t.match(/ffl|level|parapet/gi) ?? []).length * 0.2 });
    }
    if (SECTION.test(t) && !ELEVATION.test(t.replace(SECTION, ""))) cands.push({ i, kind: "section", score: 5 + (t.match(/ffl|level/gi) ?? []).length * 0.2 });
  });
  const chosen: Record<number, string> = {};
  const take = (c: Cand, tag: string) => { if (!(c.i in chosen) && Object.keys(chosen).length < MAX_SHEETS) chosen[c.i] = tag; };
  const best = (kind: string) => cands.filter((c) => c.kind === kind && !(c.i in chosen)).sort((a, b) => b.score - a.score)[0];
  // one plan per storey (the best-scoring sheet of each), then the site, the elevations (one per facing, up to four)
  // and up to two sections
  for (const [name] of STOREYS) { const c = best(`plan:${name}`); if (c) take(c, `plan:${name}`); }
  const site = best("site"); if (site) take(site, "site");
  const facings = [...new Set(cands.filter((c) => c.kind.startsWith("elevation:")).map((c) => c.kind))];
  const elevs = facings.flatMap((k) => (k === "elevation:" ? cands.filter((c) => c.kind === k).sort((a, b) => b.score - a.score) : [best(k)].filter(Boolean) as Cand[]));
  elevs.slice(0, 4).forEach((c) => take(c, "elevation"));
  for (let k = 0; k < 2; k++) { const c = best("section"); if (c) take(c, "section"); }
  if (Object.keys(chosen).length < 3) return {};
  // the first page carries the title block, which names the project and the document
  if (!(0 in chosen)) chosen[0] = "read";
  return chosen;
}

/** Sheets to read in parts: each floor plan on its own so it can be studied, other sheets in pairs, in page order. */
export function partsOf(tags: Record<number, string>) {
  const pages = Object.keys(tags).map(Number).sort((a, b) => a - b);
  const plans = pages.filter((p) => tags[p].startsWith("plan:")).map((p) => [p]);
  const rest = pages.filter((p) => !tags[p].startsWith("plan:"));
  const pairs: number[][] = [];
  for (let i = 0; i < rest.length; i += PAGES_PER_PART) pairs.push(rest.slice(i, i + PAGES_PER_PART));
  return [...pairs, ...plans].sort((a, b) => a[0] - b[0]);
}
