// Which pages of a project document are worth reading, grouped into small parts. Shared by the browser (which
// renders the chosen pages as pictures) and the server fallback. Page 1 (cover, title block) always counts, then the
// pages whose text mentions the plot, zoning, levels, permits or rooms, so floor plans get read. A design pack
// (concept boards and material call-outs) is read page by page, as each page can carry a room's finishes.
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
    // a divider page with a lone heading scores low next to the drawing it introduces
    const score = texts.map((s, i) => ({ i, s: (s.match(KEYWORDS) ?? []).length + (s.length > 200 ? 1 : 0) }));
    pages = [0, ...score.filter((x) => x.i > 0 && x.s > 1).sort((a, b) => b.s - a.s).map((x) => x.i)].slice(0, MAX_PAGES).sort((a, b) => a - b);
    if (pages.length < 3) pages = [...new Set([...pages, 1, 2, 3].filter((i) => i < total))].slice(0, MAX_PAGES).sort((a, b) => a - b);
  } else pages = [...Array(Math.min(total, 4)).keys()];
  const parts: number[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_PART) parts.push(pages.slice(i, i + PAGES_PER_PART));
  return parts;
}
