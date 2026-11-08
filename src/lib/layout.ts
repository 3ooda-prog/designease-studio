// What one sellable item of a product is, and how it goes on a floor or wall. A catalogue photo can't tell these
// apart on its own: a herringbone mosaic is one mesh sheet with the pattern fixed on it, while herringbone planks
// are single pieces laid in the pattern on site; a subway tile is one small rectangle usually laid in brick bond;
// a pool mosaic is a sheet of small chips, often priced per sheet; an edge stick is a trim, sold per piece.
// The PDF reader asks Claude for this; any other CSV gets it from the product's name, sizes and description.

export const UNITS = ["tile", "sheet", "trim", "brick", "slab"] as const;
export const SHAPES = ["square", "rectangle", "hexagon", "chevron", "penny", "fishscale", "arabesque", "octagon", "triangle", "diamond", "picket", "irregular"] as const;
export const PATTERNS = ["stack", "brick", "third", "vertical-stack", "herringbone", "double-herringbone", "chevron", "basketweave", "diagonal", "versailles", "random"] as const;
export type Unit = (typeof UNITS)[number];
export type Shape = (typeof SHAPES)[number];
export type Pattern = (typeof PATTERNS)[number];

export type Format = { item_cm: [number, number] | null; piece_cm: [number, number] | null };
export type Layout = {
  unit: Unit;                       // what one sellable item is
  shape: Shape;                     // the shape of one piece (one chip for a sheet)
  item_cm: [number, number] | null; // one sellable item: the tile, or the whole mesh sheet
  piece_cm: [number, number] | null;// one chip or stick on a sheet (null for single pieces)
  pieces_per_sheet: number | null;
  formats?: Format[];               // a mosaic sold in several sheet and chip sizes, one pair each
  pattern_on_sheet: Pattern | null; // the pattern fixed on a sheet (a herringbone mosaic), laid sheet by sheet
  laying_patterns: Pattern[];       // how single pieces can be laid on site, the catalogue's own first
  handed: boolean;                  // left and right pieces (chevron A and B) that go together
  trim: string | null;              // bullnose, edge, skirting, step... for trims
  source: "catalogue" | "name" | "person";
};

export const UNIT_LABEL: Record<Unit, string> = { tile: "Single tile", sheet: "Mesh-mounted sheet", trim: "Trim piece", brick: "Brick or brick slip", slab: "Large slab" };
export const SHAPE_LABEL: Record<Shape, string> = { square: "Square", rectangle: "Rectangle", hexagon: "Hexagon", chevron: "Chevron (angled ends)", penny: "Penny round", fishscale: "Fish scale", arabesque: "Arabesque or lantern", octagon: "Octagon and dot", triangle: "Triangle", diamond: "Diamond", picket: "Picket (pointed ends)", irregular: "Irregular" };
export const PATTERN_LABEL: Record<Pattern, string> = {
  stack: "Straight stack", brick: "Brick bond (half offset)", third: "Third offset", "vertical-stack": "Vertical stack", herringbone: "Herringbone (fishbone)",
  "double-herringbone": "Double herringbone", chevron: "Chevron", basketweave: "Basketweave", diagonal: "Diagonal", versailles: "Versailles (modular)", random: "Random",
};

const asCm = (w: number, h: number): [number, number] => { const k = Math.max(w, h) > 400 ? 0.1 : 1; return [+(w * k).toFixed(2), +(h * k).toFixed(2)]; };
const dims = (s: string) => { const m = s.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i); return m ? asCm(Number(m[1]), Number(m[2])) : null; };
// "31x31(5x5chips)" or "10x10(32x32sheet)": the sellable item and the piece inside it
export function sizeParts(cell: string) {
  const s = cell.replace(/×/g, "x");
  const inner = s.match(/\(([^)]*)\)/)?.[1] ?? "";
  const outer = s.replace(/\([^)]*\)/, "");
  const a = dims(outer), b = inner ? dims(inner) : null;
  if (b && /sheet|mesh|net/i.test(inner)) return { item: b, piece: a };
  return { item: a, piece: b && /chip|tess|piece|stick|mosa/i.test(inner) ? b : b };
}

const has = (t: string, re: RegExp) => re.test(t);
const TRIM = /\b(pool ?edge|bull ?nose|edge ?stick|edge ?trim|listel+o?|skirting|skirt|step ?tread|stair ?tread|tread|step\b|nosing|quarter ?round|pencil|border|torel+o|cubrecanto|jolly|corner piece|angle piece|trim|rodapi[eé]|pelda[nñ]o|z[oó]calo|moulding|molding|sill|coping|rod\.?|zanqu[ií]n|remate|tabica|moldura|cenefa|borde|u[nñ]a|media ca[nñ]a|arista|rejilla|grate|[aá]ngulo|esquina|escocia|pieza especial|special piece)\b/;
// trim words as Spanish and Italian catalogues print them, in English for the marketplace
const TRIM_EN: [RegExp, string][] = [
  [/^(rod|rodapi|z[oó]calo|skirt)/, "skirting"], [/^pelda/, "step"], [/^zanqu/, "stair skirting"], [/^tabica/, "riser"], [/^torel/, "round-edge trim"],
  [/^remate/, "finishing piece"], [/^moldura|^mo[u]?lding/, "moulding"], [/^cenefa|^border|^listel/, "border"], [/^borde|^pool ?edge/, "pool edge"],
  [/^(u[nñ]a|[aá]ngulo|esquina|corner|angle)/, "corner piece"], [/^rejilla|^grate/, "pool grate"], [/^media ca|^escocia|^quarter/, "cove"], [/^arista/, "edge"],
];
const SHEET = /\b(mosaic|mosaico|mosaik|mesh|chips?|tesserae|on (a )?sheet|per sheet|m-?stick|penny|kit ?kat|finger|pool tile|swimming|malla|mallado|tesela)\b/;
const REAL_BRICK = /\b(brick slip|clay brick|facing brick|thin brick|klinker|clinker|split brick|brick veneer|cladding brick)\b/;

/** Reads a layout from a product's own words and sizes when the catalogue didn't give one. `sure` is false
 *  when the reading rests on a weak hint, so the review page asks a person to check it. */
export function inferLayout(p: { name: string; description?: string | null; material?: string | null; sizes: string[]; priceUnit?: string | null }) {
  const name = p.name.toLowerCase(), desc = (p.description ?? "").toLowerCase(), all = `${name} ${desc} ${(p.material ?? "").toLowerCase()}`;
  const parts = p.sizes.map(sizeParts).map((x) => ({ item_cm: x.item, piece_cm: x.piece, item: x.item, piece: x.piece }));
  let item = parts.find((x) => x.item)?.item ?? null;
  let piece = parts.find((x) => x.piece)?.piece ?? null;
  const notes: string[] = [];
  let sure = true;

  let unit: Unit = "tile";
  // a narrow piece sold by the piece (a pencil, a moulding, a listello) is a trim even when its name doesn't say so
  const narrow = item && Math.min(...item) <= 3 && Math.max(...item) >= 10;
  const pieceTrim = p.priceUnit === "piece" && item && Math.min(...item) <= 8 && Math.max(...item) / Math.min(...item) >= 3;
  if (has(name, TRIM) || ((narrow || pieceTrim) && !has(all, SHEET))) unit = "trim";
  else if (has(all, REAL_BRICK)) unit = "brick";
  else if (has(name, SHEET) || piece || p.priceUnit === "sheet" || has(desc, /\b(mosaic|mesh|chips?|sheets?)\b/) && has(desc, /\bsheets?\b/)) unit = "sheet";
  else if (item && (Math.max(...item) >= 160 || Math.min(...item) >= 100)) unit = "slab";

  if (unit === "sheet" && !piece) {
    const m = desc.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:cm|mm)?\s*(?:chips?|tesserae|pieces?|sticks?|tiles?)/);
    if (m) piece = asCm(Number(m[1]), Number(m[2]));
    else if (has(name, /\((\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\)/)) { const n = name.match(/\((\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\)/)!; piece = asCm(Number(n[1]), Number(n[2])); }
    else notes.push("Mosaic sheet: the chip size isn't given");
  }
  // a mosaic named as a sheet but listed only by its chip ("5x5"): the size given is the chip
  if (unit === "sheet" && item && piece && item[0] < piece[0]) [item, piece] = [piece, item];

  const herring = has(all, /\b(herring ?bone|fish ?bone|spina|spiga|spigato|chevron|parquet)\b/);
  const chevron = has(name, /\bchevron\b/);
  const ratio = item ? Math.max(...item) / Math.min(...item) : 1;
  const bricky = has(name, /\b(subway|metro|brick|bevel(l?ed)?|biselado|diamante)\b/) || (unit === "tile" && item != null && ratio >= 2.5 && Math.min(...item) <= 10);
  const plank = unit !== "sheet" && ratio >= 4;

  let shape: Shape = item && Math.abs(item[0] - item[1]) < 0.5 ? "square" : "rectangle";
  if (has(name, /\bhex/)) shape = "hexagon";
  else if (chevron) shape = "chevron";
  else if (has(name, /\b(penny|penny ?round|circle|round mosaic|dot mosaic)\b/)) shape = "penny";
  else if (has(name, /\b(fish ?scale|scales?|escamas?|fan)\b/)) shape = "fishscale";
  else if (has(name, /\bpicket\b/)) shape = "picket";
  else if (has(name, /\b(arabesque|lantern|marrakech|provenzal)\b/)) shape = "arabesque";
  else if (has(name, /\b(octagon|cabochon|octogonal)\b/)) shape = "octagon";
  else if (has(name, /\b(triangle|triangular|triangolo)\b/)) shape = "triangle";
  else if (has(name, /\b(rhomb(us)?|losange|lozenge|diamond shape)\b/)) shape = "diamond";
  if (unit === "sheet" && piece) shape = shape === "rectangle" || shape === "square" ? (Math.abs(piece[0] - piece[1]) < 0.5 ? "square" : "rectangle") : shape;

  let pattern_on_sheet: Pattern | null = null, laying: Pattern[] = [];
  if (unit === "sheet") {
    pattern_on_sheet = chevron ? "chevron" : herring ? "herringbone" : has(name, /basket/) ? "basketweave" : piece && Math.max(...piece) / Math.min(...piece) >= 2.5 ? "brick" : "stack";
    if (has(name, /m-?stick|stick|finger|kit ?kat/) && !herring) pattern_on_sheet = "vertical-stack";
  } else if (unit === "trim") laying = [];
  else if (chevron) laying = ["chevron"];
  else if (herring) laying = ["herringbone", "double-herringbone"];
  else if (shape === "hexagon" || shape === "penny" || shape === "fishscale" || shape === "arabesque" || shape === "octagon" || shape === "triangle" || shape === "diamond" || shape === "picket") laying = ["stack"];
  else if (unit === "brick") laying = ["brick", "stack", "herringbone", "basketweave"];
  else if (bricky) laying = ["brick", "stack", "vertical-stack", "herringbone"];
  else if (plank) laying = ["third", "brick", "random", "herringbone"];
  else if (shape === "square") laying = ["stack", "brick", "diagonal"];
  else laying = ["stack", "brick", "third"];

  const pps = unit === "sheet" && item && piece ? Math.max(1, Math.round((item[0] / piece[0]) * (item[1] / piece[1]))) : null;
  const handed = chevron || has(name, /\b(left|right|izq|dcha|sx|dx)\b/) || (herring && has(name, /\b[ab]\b/));
  const word = (name.match(TRIM)?.[1] ?? "trim").replace(/\s+/g, " ").replace(/\.$/, "");
  const trim = unit === "trim" ? (TRIM_EN.find(([re]) => re.test(word))?.[1] ?? word) : null;
  if (unit === "tile" && has(desc, /\bmosaic\b/) && !has(name, SHEET)) { sure = false; notes.push("The description mentions a mosaic: check whether it is sold as sheets"); }
  if (herring && unit === "tile" && !chevron && item && ratio < 2.5) { sure = false; notes.push("Herringbone named, but the piece isn't plank-shaped: check whether it is a herringbone sheet or a printed design"); }
  const pairs = parts.filter((x) => x.item && x.piece) as Format[];
  const formats = unit === "sheet" && pairs.length > 1 ? pairs.map((x) => (x.item_cm![0] < x.piece_cm![0] ? { item_cm: x.piece_cm, piece_cm: x.item_cm } : x)) : undefined;
  return { layout: { unit, shape, item_cm: item, piece_cm: piece, pieces_per_sheet: pps, ...(formats ? { formats } : {}), pattern_on_sheet, laying_patterns: laying, handed, trim, source: "name" } as Layout, sure, notes };
}

// The reader's answer (or a CSV's Layout column) made safe: unknown words dropped, sizes parsed to centimetres.
export function normaliseLayout(x: unknown, fallback: Layout): Layout {
  if (!x || typeof x !== "object") return fallback;
  const o = x as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T) => (list.includes(String(v ?? "").toLowerCase() as T) ? (String(v).toLowerCase() as T) : d);
  const size = (v: unknown) => (Array.isArray(v) && v.length === 2 && v.every((n) => Number(n) > 0) ? asCm(Number(v[0]), Number(v[1])) : typeof v === "string" && v.trim() ? dims(v) : null);
  const pats = (Array.isArray(o.laying_patterns) ? o.laying_patterns : []).map((p) => String(p).toLowerCase()).filter((p): p is Pattern => (PATTERNS as readonly string[]).includes(p));
  const unit = pick(o.unit, UNITS, fallback.unit);
  const piece = size(o.piece_cm ?? o.piece_size) ?? (unit === "sheet" ? fallback.piece_cm : null);
  const item = size(o.item_cm ?? o.item_size) ?? fallback.item_cm;
  const pos = String(o.pattern_on_sheet ?? "").toLowerCase();
  // "31x31 / 29.7x29.7" with "5x5 / 2.5x2.5": one sheet size per chip size
  const many = (v: unknown) => (typeof v === "string" ? v.split(/[/;,|]| or /).map((t) => dims(t)).filter((d): d is [number, number] => !!d) : []);
  const items = many(o.item_size), pieces = many(o.piece_size);
  const formats: Format[] | undefined = Array.isArray(o.formats) ? (o.formats as Format[]).map((x) => ({ item_cm: size(x.item_cm), piece_cm: size(x.piece_cm) }))
    : unit === "sheet" && items.length > 1 && items.length === pieces.length ? items.map((it, i) => ({ item_cm: it, piece_cm: pieces[i] })) : unit === "sheet" ? fallback.formats : undefined;
  return {
    ...(formats && formats.length > 1 ? { formats } : {}),
    unit, shape: pick(o.shape, SHAPES, fallback.shape), item_cm: item, piece_cm: piece,
    pieces_per_sheet: Number(o.pieces_per_sheet) > 0 ? Math.round(Number(o.pieces_per_sheet)) : unit === "sheet" && item && piece ? Math.max(1, Math.round((item[0] / piece[0]) * (item[1] / piece[1]))) : null,
    pattern_on_sheet: unit === "sheet" ? ((PATTERNS as readonly string[]).includes(pos) ? (pos as Pattern) : fallback.pattern_on_sheet ?? "stack") : null,
    laying_patterns: unit === "sheet" || unit === "trim" ? [] : pats.length ? [...new Set(pats)] : fallback.laying_patterns,
    handed: typeof o.handed === "boolean" ? o.handed : fallback.handed,
    trim: unit === "trim" ? String(o.trim ?? o.trim_kind ?? fallback.trim ?? "trim").trim() || "trim" : null,
    source: o.source === "person" ? "person" : o.source === "name" ? "name" : "catalogue",
  };
}

/** The numbers the 2D and 3D views draw from: tw/th are one sellable item in metres (a whole mesh sheet for a
 *  mosaic); piece and pattern say what is drawn on it; shape when the piece isn't a rectangle. */
export function renderLayout(l: Layout) {
  const r: { tw?: number; th?: number; piece?: [number, number] | null; pattern?: Pattern | null; shape?: Shape | null } = { piece: null, pattern: null, shape: null };
  if (l.item_cm) { r.tw = +(l.item_cm[0] / 100).toFixed(3); r.th = +(l.item_cm[1] / 100).toFixed(3); }
  if (l.unit === "sheet" && l.piece_cm) { r.piece = [+(l.piece_cm[0] / 100).toFixed(3), +(l.piece_cm[1] / 100).toFixed(3)]; r.pattern = l.pattern_on_sheet ?? "stack"; }
  else if (l.laying_patterns[0]) r.pattern = l.laying_patterns[0];
  if (l.shape !== "square" && l.shape !== "rectangle") r.shape = l.shape;
  return r;
}

const fmt = (s:[number, number] | null) => (s ? `${+s[0].toFixed(1)}×${+s[1].toFixed(1)} cm` : "");
/** One line for people: "Mesh-mounted sheet 30×30 cm of 5×5 cm chips, herringbone on the sheet". */
export function layoutLabel(l: Layout | null | undefined) {
  if (!l) return "";
  const chips = l.shape === "rectangle" || l.shape === "square" ? "chips" : `${SHAPE_LABEL[l.shape].toLowerCase()} chips`;
  if (l.unit === "sheet" && l.formats && l.formats.length > 1) return `Mesh-mounted sheets: ${l.formats.map((x) => `${fmt(x.item_cm)} of ${fmt(x.piece_cm)}`).join(", ")} ${chips}${l.pattern_on_sheet && l.pattern_on_sheet !== "stack" ? `, ${PATTERN_LABEL[l.pattern_on_sheet].toLowerCase()} on the sheet` : ""}`;
  if (l.unit === "sheet") return [`Mesh-mounted sheet${l.item_cm ? ` ${fmt(l.item_cm)}` : ""}`, l.piece_cm ? `of ${fmt(l.piece_cm)} ${chips}` : chips === "chips" ? "" : `of ${chips}`,
    l.pattern_on_sheet && l.pattern_on_sheet !== "stack" ? `, ${PATTERN_LABEL[l.pattern_on_sheet].toLowerCase()} on the sheet` : ""].filter(Boolean).join(" ").replace(" ,", ",");
  if (l.unit === "trim") return `Trim piece${l.trim && l.trim !== "trim" ? ` (${l.trim})` : ""}${l.item_cm ? ` ${fmt(l.item_cm)}` : ""}`;
  const shape = l.shape === "square" || l.shape === "rectangle" ? "" : ` ${SHAPE_LABEL[l.shape].toLowerCase()}`;
  const lay = l.laying_patterns.length ? `, laid ${l.laying_patterns.slice(0, 3).map((p) => PATTERN_LABEL[p].toLowerCase()).join(" or ")}` : "";
  return `${UNIT_LABEL[l.unit]}${shape}${l.item_cm ? ` ${fmt(l.item_cm)}` : ""}${l.handed ? ", left and right pieces" : ""}${lay}`;
}
