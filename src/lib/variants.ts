// Colour and style variants of one marketplace product.
// face = one tile close-up, sample = several tiles laid (with how many across and down), rooms = scenes.

export type Variant = {
  key: string;                 // stable id inside the product, e.g. "white" or "white-decor"
  colour: string;
  style: string;               // "Plain", "Decor", "Rounded corner"...
  hex: string | null;
  hex_source: "photo" | "catalogue" | "name" | null;
  codes: string[];
  face: string | null;
  sample: string | null;
  sample_tiles: [number, number] | null;
  rooms: string[];
};

export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const variantKey = (colour: string, style: string) => [slug(colour) || "standard", style && !/^plain$/i.test(style) ? slug(style) : ""].filter(Boolean).join("-");

// Plain pieces first, then by colour order as found.
export function sortVariants(vs: Variant[]) {
  const colours = [...new Set(vs.map((v) => v.colour))];
  return vs.slice().sort((a, b) => (colours.indexOf(a.colour) - colours.indexOf(b.colour)) || (Number(!/^plain$/i.test(a.style)) - Number(!/^plain$/i.test(b.style))));
}

// One swatch per colour (the plain piece when there is one).
export function colours(vs: Variant[]) {
  const out = new Map<string, Variant>();
  sortVariants(vs).forEach((v) => { if (!out.has(v.colour)) out.set(v.colour, v); });
  return [...out.values()];
}

// The picture to show for a variant: its own close-up, its own laid sample, then the product's.
export function primaryImage(v: Variant | undefined, productImages: string[]) {
  return v?.face ?? v?.sample ?? v?.rooms[0] ?? productImages[0] ?? null;
}

// A variant without its own photo borrows another colour's close-up, recoloured; the UI says so.
export function borrowFrom(v: Variant, all: Variant[]) {
  if (v.face || v.sample) return null;
  return all.find((o) => o.style === v.style && (o.face || o.sample)) ?? all.find((o) => o.face || o.sample) ?? null;
}

// Recolours a photo to a target colour while keeping its texture: luminance of the source times the new colour,
// rescaled so the photo's mean lightness lands on the target's.
export function tintImage(img: HTMLImageElement, hex: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const x = c.getContext("2d")!;
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  const n = parseInt(hex.slice(1), 16), tr = n >> 16, tg = (n >> 8) & 255, tb = n & 255;
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) sum += p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114;
  const mean = sum / (p.length / 4) || 1;
  for (let i = 0; i < p.length; i += 4) {
    const k = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) / mean;
    p[i] = Math.min(255, tr * k); p[i + 1] = Math.min(255, tg * k); p[i + 2] = Math.min(255, tb * k);
  }
  x.putImageData(d, 0, 0);
  return c;
}

// A catalogue crop of the tile itself (face, surface swatch or laid sample), as opposed to a room scene.
export const isCloseUp = (url: string) => /-(face|sample|surface)\b/i.test(url);
