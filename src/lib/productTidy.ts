// Tidies what a catalogue import read about each product's colour and finish, at upload and over products already
// in the marketplace. Mistakes it corrects, all seen in bulk imports:
// - the colour family came from the nearest of seven fixed swatches, so terracotta read as Grey, ochre as Green and
//   blue-grey as Green; it is now read from hue and lightness, with the colour's own name settling close calls
// - the colour was taken from the wrong word of the name: a finish ("Rex Pearl Shine" -> Shine) or a series name
//   ("Pim Night" -> Pim)
// - the finish was left blank although the name states it (Honed, Shine, Crackled, Anti-slip)
// - trims and steps whose only picture is a technical line drawing had their colour read from the white page
//   (#FFFFFF), so they drew white everywhere; they take the surface of the matching tile of the same series instead
import type { Variant } from "@/lib/variants";

export const FAMILIES = ["White", "Beige", "Grey", "Black", "Brown", "Red", "Yellow", "Green", "Blue", "Pink"] as const;
export type Family = (typeof FAMILIES)[number];
export const FAMILY_HEX: Record<Family, string> = { White: "#F2F0EB", Beige: "#D8C6A6", Grey: "#9A9A96", Black: "#262626", Brown: "#7A5338", Red: "#A3473A", Yellow: "#D9B44A", Green: "#6F8F68", Blue: "#3E5F86", Pink: "#D9A7A5" };

// colour words in the languages catalogues use, by family
const WORDS: Record<Family, string[]> = {
  White: ["white", "bianco", "blanco", "blanc", "weiss", "snow", "ice", "polar", "nieve", "chalk", "milk"],
  Beige: ["beige", "cream", "crema", "creme", "ivory", "marfil", "avorio", "sand", "sabbia", "arena", "bone", "almond", "greige", "taupe", "camel", "champagne", "linen", "vanilla", "hueso", "biscuit", "dune", "desert"],
  Grey: ["grey", "gray", "grigio", "gris", "silver", "plata", "argento", "ash", "cenere", "ceniza", "cement", "cemento", "concrete", "smoke", "fumo", "humo", "lead", "steel", "acero", "perla", "pearl", "pumice", "fog", "mist", "nebbia", "stone", "pietra", "piedra", "platinum", "titanium", "zinc", "slate", "pizarra"],
  Black: ["black", "nero", "negro", "noir", "schwarz", "night", "notte", "noche", "carbon", "coal", "charcoal", "ebony", "basalto", "basalt", "anthracite", "antracita", "antracite", "graphite", "grafito", "grafite", "onyx", "lava", "volcano", "midnight"],
  Brown: ["brown", "marrone", "marron", "moka", "mocha", "noce", "nogal", "walnut", "oak", "roble", "rovere", "quercia", "teak", "wenge", "chocolate", "cioccolato", "cocoa", "cacao", "cognac", "caramel", "nut", "tabacco", "tobacco", "tabaco", "corten", "rust", "oxido", "bronze", "bronzo", "coffee", "cafe", "chestnut", "castano", "natural", "naturale", "wood", "legno", "madera", "terra", "tierra", "cotto", "clay", "mud"],
  Red: ["red", "rosso", "rojo", "rouge", "rot", "ruby", "burgundy", "bordeaux", "granate", "cherry", "wine", "vino", "brick", "ladrillo", "terracotta", "terracota", "coral", "vermilion", "scarlet", "fire"],
  Yellow: ["yellow", "giallo", "amarillo", "jaune", "gold", "oro", "dorado", "mustard", "mostaza", "ochre", "ocher", "ocre", "ocra", "lemon", "saffron", "sun", "sol"],
  Green: ["green", "verde", "vert", "gruen", "sage", "salvia", "olive", "oliva", "emerald", "esmeralda", "jade", "mint", "menta", "palm", "forest", "bosque", "moss", "musgo", "pine", "lime", "kale", "pistachio", "pistacho", "malachite", "victorian green"],
  Blue: ["blue", "blu", "azul", "azzurro", "bleu", "blau", "azure", "navy", "marino", "turquoise", "turquesa", "turchese", "aqua", "acqua", "agua", "aquamarine", "celeste", "cielo", "sky", "ocean", "oceano", "petrol", "teal", "indigo", "cobalt", "cobalto", "denim", "sea", "mar", "mare", "bluestone", "lagoon", "laguna", "marine"],
  Pink: ["pink", "rosa", "rose", "blush", "salmon", "salmone", "peach", "melocoton", "nude", "violet", "violeta", "viola", "lilac", "lila", "lavender", "lavanda", "purple", "mauve", "plum"],
};
const WORD_FAMILY = new Map<string, Family>();
for (const f of FAMILIES) for (const w of WORDS[f]) WORD_FAMILY.set(w, f);

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const wordsOf = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
/** The family a colour's name states, if any: "Victorian Green" -> Green, "Acqua" -> Blue. */
export function familyFromWords(text: string): Family | null {
  const ws = wordsOf(text);
  for (let i = ws.length - 1; i >= 0; i--) { const f = WORD_FAMILY.get(ws[i]); if (f) return f; }
  return null;
}

function hsl(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn, l = (mx + mn) / 2;
  let h = 0;
  if (c > 0) h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return { h: h * 60, c, l };
}

/** The family a colour value looks like, from its hue, colourfulness and lightness. */
export function familyFromHex(hex: string): Family {
  const { h, c, l } = hsl(hex);
  if (l < 0.17 || (l < 0.24 && c < 0.12)) return "Black";
  if (c < 0.07) return l > 0.84 ? "White" : l < 0.24 ? "Black" : (h >= 20 && h < 60 && c >= 0.045 && l > 0.6) ? "Beige" : "Grey";
  if (h < 15 || h >= 335) return c > 0.22 ? (l > 0.68 ? "Pink" : "Red") : l > 0.6 ? "Pink" : "Brown";
  if (h < 45) return c > 0.3 && l < 0.6 && h < 25 ? "Red" : l > 0.62 ? "Beige" : "Brown";
  if (h < 68) return c > 0.3 && l > 0.45 ? "Yellow" : l > 0.6 ? "Beige" : "Brown";
  if (h < 170) return "Green";
  if (h < 265) return "Blue";
  return "Pink";
}

/** The colour family: the colour's own name when the colour value doesn't contradict it, else the value's look. */
export function colourFamily(hex: string | null, name = ""): Family | null {
  const said = familyFromWords(name);
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return said;
  const seen = familyFromHex(hex);
  if (!said || said === seen) return seen;
  const { c, l } = hsl(hex);
  // a name is trusted unless the photo plainly says otherwise: a "Coal" pattern that is mostly white, a "White"
  // that photographs dark
  const fits: Record<Family, boolean> = {
    Black: l < 0.36, White: l > 0.72 && c < 0.16, Grey: c < 0.2 && l > 0.15 && l < 0.88, Beige: l > 0.5 && l < 0.93, Brown: l < 0.72 && l > 0.12,
    Red: c > 0.1 && l < 0.75, Yellow: c > 0.12 && l > 0.3, Green: c > 0.03 && l < 0.9, Blue: c > 0.025 && l < 0.9, Pink: c > 0.05 && l > 0.35,
  };
  return fits[said] ? said : seen;
}

// finish words in names, and the finish each one means
const FINISH: [RegExp, string][] = [
  [/\b(honed|apomazado|levigato|levigado)\b/i, "Honed"], [/\b(lappato|lapado|lappata|semi.?polished|semipulido)\b/i, "Lappato"],
  [/\b(polished|pulido|lucidato|lux|luxe|mirror)\b/i, "Polished"], [/\b(shine|gloss|glossy|brillo|brillante|lucido|crackled?|craquele)\b/i, "Gloss"],
  [/\b(satin|satinado|satinato|silk|seda)\b/i, "Satin"], [/\b(matt?e?|mate|opaco|natural finish)\b/i, "Matt"],
  [/\b(anti.?slip|antislip|antidesl\w*|ant\.|grip|r11|r12|r13|outdoor|exterior)\b/i, "Anti-slip"],
  [/\b(structured?|textured?|relief|relieve|rustic|rustico)\b/i, "Structured"],
];
const FINISH_WORD = /^(shine|gloss|glossy|brillo|honed|crackled?|craquele|matt?e?|mate|polished|pulido|lux|luxe|lappato|lapado|satin|silk|anti|slip|antislip|ant|grip|rect|rectified|r1[0-3]|[abc]|i{1,3}|iv|\d+)$/i;
// pieces of a series that are not colours: trims, steps, decors and their parts
const PIECE = /^(decor|deco|set|rod|rodapie|skirting|peldano|peld|remate|bullnose|zocalo|arista|borde|moldura|torello|listello|list|malla|mosaic|mosaico|stick|m|hexa|hexagon|cenefa|tira|recto|ant|c1|c2|c3|desbordante|rejilla|pieza|angulo|esquina|inglete|tapa|cubrecanto|edge|off|on|the|of|is|this|el|la|de|di|del|and|y)$/i;

/** Finishes stated in a product's name, for products imported with none. */
export function finishesFromName(name: string): string[] {
  return [...new Set(FINISH.filter(([re]) => re.test(name)).map(([, f]) => f))];
}

/** The colour a product name ends on: its last word that is neither a finish nor a piece word. */
export function colourFromName(name: string): string | null {
  const ws = name.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}.'-]/gu, "")).filter(Boolean);
  const ok = (w: string) => !FINISH_WORD.test(w.replace(/\.$/, "")) && !PIECE.test(w.replace(/\.$/, ""));
  // a known colour word wins ("Mirror Gold Hard A" -> Gold), else the last word that isn't a finish or a piece
  for (let i = ws.length - 1; i >= 0; i--) if (ok(ws[i]) && familyFromWords(ws[i])) return ws[i];
  for (let i = ws.length - 1; i > 0; i--) if (ok(ws[i])) return ws[i];
  return null;
}

export type TidyProduct = { id?: string; serial_id: string; name: string; finish: string[]; colour_family: string | null; anti_slip?: boolean; images: string[]; variants: Variant[]; render?: Record<string, unknown> | null };
export type TidyPatch = { finish?: string[]; colour_family?: string | null; anti_slip?: boolean; variants?: Variant[]; render?: Record<string, unknown>; notes: string[] };

const WHITE_PAGE = /^#F[A-F0-9]F[A-F0-9]F[A-F0-9]$/i;
const hasPhoto = (v: Variant) => !!(v.face || v.sample);
const seriesWords = (name: string, colour: string) => { const c = new Set(wordsOf(colour)); return wordsOf(name).filter((w) => !c.has(w) && !PIECE.test(w) && !FINISH_WORD.test(w)); };

/** A product of the same catalogue with a real photo of the same colour and series, for pieces drawn as diagrams. */
export function siblingFor(p: TidyProduct, colour: string, all: TidyProduct[]) {
  const mine = new Set(seriesWords(p.name, colour));
  const c = plain(colour);
  let best: { p: TidyProduct; v: Variant; score: number } | null = null;
  for (const o of all) {
    if (o === p || o.serial_id === p.serial_id) continue;
    for (const v of o.variants) {
      if (!hasPhoto(v) || plain(v.colour) !== c) continue;
      const theirs = seriesWords(o.name, v.colour);
      // every series word of the sibling is in this piece's name ("Oregon Roble" for "Peldano Recto Oregon Roble")
      if (!theirs.length || !theirs.every((w) => mine.has(w))) continue;
      // prefer the plain tile (fewest extra words, a face over a sample)
      const score = theirs.length * 10 - wordsOf(o.name).length + (v.face ? 1 : 0);
      if (!best || score > best.score) best = { p: o, v, score };
    }
  }
  return best;
}

/** What should change on one product; an empty patch (notes only) when it is already right. */
export function tidyProduct(p: TidyProduct, all: TidyProduct[]): TidyPatch {
  const out: TidyPatch = { notes: [] };
  let changed = false;
  const variants = p.variants.map((v) => ({ ...v }));
  for (const v of variants) {
    // colour named after a finish or a series word: take the colour the name ends on
    const fromName = colourFromName(p.name);
    if (fromName && plain(fromName) !== plain(v.colour) && p.variants.length === 1 &&
        (FINISH_WORD.test(v.colour) || (familyFromWords(fromName) && !familyFromWords(v.colour) && new RegExp(`\\b${fromName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i").test(p.name.trim())))) {
      out.notes.push(`colour ${v.colour} -> ${fromName}`); v.colour = fromName; changed = true;
    }
    // a technical drawing only: borrow the surface of the matching tile in the same series
    if (!hasPhoto(v)) {
      const sib = siblingFor(p, v.colour, all);
      if (sib) {
        v.face = sib.v.face; v.sample = sib.v.sample; v.sample_tiles = sib.v.sample_tiles; v.hex = sib.v.hex; v.hex_source = sib.v.hex_source;
        out.notes.push(`surface from ${sib.p.serial_id} ${sib.p.name}`); changed = true;
      } else if (v.hex && WHITE_PAGE.test(v.hex) && familyFromWords(v.colour) !== "White") {
        // the white page is not the tile's colour: the colour's name is a better guide, else leave it unknown
        const f = familyFromWords(`${v.colour} ${p.name}`);
        v.hex = f ? FAMILY_HEX[f] : null; v.hex_source = f ? "name" : null;
        out.notes.push(`white page colour dropped${f ? `, ${f} from the name` : ""}`); changed = true;
      }
    }
  }
  if (changed) out.variants = variants;
  const lead = variants[0];
  if (lead && p.render && lead.hex && p.render.base !== lead.hex) out.render = { ...p.render, base: lead.hex };
  else if (lead && p.render && !lead.hex && p.render.base && WHITE_PAGE.test(String(p.render.base))) { const r = { ...p.render }; delete r.base; out.render = r; }
  // the colour's own name, not series words like "Brick" or "Concrete" elsewhere in the product name
  const base = lead?.hex ?? (p.render?.base as string | undefined) ?? (p.render?.hex as string | undefined) ?? null;
  const fam = colourFamily(base, lead?.colour || colourFromName(p.name) || "");
  if (fam && fam !== p.colour_family) { out.colour_family = fam; out.notes.push(`family ${p.colour_family ?? "none"} -> ${fam}`); }
  if (!p.finish.length) {
    const f = finishesFromName(p.name);
    if (f.length) { out.finish = f; out.notes.push(`finish ${f.join(", ")}`); }
  }
  if (!p.anti_slip && /anti.?slip|antislip|\bant\./i.test(p.name)) { out.anti_slip = true; out.notes.push("anti-slip"); }
  return out;
}

export const patchIsEmpty = (t: TidyPatch) => Object.keys(t).length === 1;
