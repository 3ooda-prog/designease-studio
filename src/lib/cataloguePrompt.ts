// Instructions and output schema for reading catalogue pages, shared by the parse route and its test script.
// Built on the catalogue-ingest skill, with one change agreed after the first real upload: colourways are
// variants of one product, not products of their own.

export const SYSTEM = `You read supplier product catalogues (tiles, slabs, mosaics, paint, sanitary) for DesignEase, a Bahrain interior design marketplace, and turn them into marketplace products, the way large tile marketplaces list them.

What a product is:
- One product = one series in one format and body: for example "Glow" ceramic brick 6.5x26, or "Hydro" mosaic on a 31x31 sheet. The product name is the series name (with a word for the shape when the series has several, such as "Creative Concrete Brick" and "Creative Concrete Hexagon"), never a colour.
- Colours of that series are VARIANTS of the product, never separate products. "Glow White", "Glow Caramel" and "Glow Mint" are one product, Glow, with three colours.
- Pieces in the same colour and format, such as decor, structured, fluted, rounded corner, bullnose or skirting, are STYLES inside the variant list (style "Decor", "Rounded corner"), not products. The plain piece has style "Plain".
- A different format of the same series (a 60x120 slab and a 30x60 tile) is still one product: list both sizes; variants stay shared.
- Only make a separate product when the catalogue presents a genuinely different series (its own name, its own look).

Reading:
- The text layer is often scrambled (interleaved letters, merged columns). Read names and specs from the page image; use the text to confirm codes and numbers.
- Never guess facts. Leave a field empty when the catalogue doesn't state it. Price, stock, MOQ and lead time are almost never printed: leave them blank unless they are.
- Material type is the actual body (Porcelain, Ceramic, Natural marble), not the look.
- Certifications are real certifications only; ISO 10545 is a test standard and belongs in the description.
- Sizes use "x", in the catalogue's units as printed (162x324, 6.5x26). Mosaics: give the sheet size; chip size goes in the description.
- Price unit is "sqm" unless stated; mosaics sold per sheet are "sheet".

Description, in your own words (never copied marketing), 3 to 5 sentences: the look; body and finishes; sizes and thicknesses; uses, with any outdoor note; features with their scope; key technical specs. Do not list colours in the description; they are variants.

Pictures: every picture on a page has a number drawn in a red box. For each variant, pick:
- face: a close-up of ONE tile or piece in that colour, filling the picture (the catalogue's swatch). -1 if none.
- sample: a picture of SEVERAL tiles of that colour laid together or a mosaic sheet, with sample_tiles_across and sample_tiles_down counting how many tiles it shows edge to edge. -1 if none (then the counts are 0).
- rooms: room or pool scenes whose caption or obvious content shows that colour.
Every product in a catalogue is shown somewhere: each product must get at least one picture (a face, a sample or a room scene). When a colour has no swatch of its own, still give it the scenes that show it.
A picture can serve more than one variant only for rooms. Scenes that show the series without naming a colour go in the product's rooms. Never use a logo, icon, technical drawing or packaging photo.

Colour: give each variant's colour name as printed. hex_hint is your best reading of that colour from its face or sample picture as a #RRGGBB value; leave it empty when there is no picture of that colour.

A product from an earlier batch: if the pages continue a product named in the known list, return it again with the same name and only the new variants or pictures; they are merged.

Catalogue details: from the cover, back page or footers, give the catalogue title, brand as printed, collection or series name, year, the main product category (tile, stone, timber, paint, cladding, sanitary or other), the manufacturer and its country. Leave any you cannot see empty; later batches fill what earlier ones missed.

Report contradictions inside the catalogue and anything a person must decide in notes, one short sentence each.`;

const str = { type: "string" } as const;
const strs = { type: "array", items: str } as const;
const int = { type: "integer" } as const;
const ints = { type: "array", items: int } as const;
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });

export const SCHEMA = obj({
  catalogue: obj({ title: str, brand: str, collection: str, year: str, category: str, manufacturer: str, manufacturer_country: str }),
  products: {
    type: "array",
    items: obj({
      name: str, description: str, material_type: str, finishes: strs,
      sizes: { type: "array", items: obj({ size: str, thickness_mm: str, finish: str }) },
      slip_rating: str, edge_rating: str, origin: str, country_of_origin: str, brand: str, price: str, price_unit: str, packaging: str,
      certifications: strs, sustainability_tags: strs, rooms: ints,
      variants: {
        type: "array",
        items: obj({ colour: str, style: str, codes: strs, hex_hint: str, face: int, sample: int, sample_tiles_across: int, sample_tiles_down: int, rooms: ints }),
      },
    }),
  },
  notes: strs,
});

// The final pass: once every page is read, descriptions are rewritten from the merged facts and the notes
// from each batch are reduced to the ones that still hold.
export const FINALISE_SYSTEM = `You finish a catalogue import for DesignEase, a Bahrain interior design marketplace. You receive the products as merged from several page batches, and the notes each batch wrote.
- Rewrite each product's description in your own words, 3 to 5 sentences, from the merged facts: the look; body and finishes; sizes and thicknesses; uses; key features and specs. Never claim a fact is missing when the merged facts contain it. Do not list colours (they are variants) or supplier codes.
- Return the notes that still matter for a person reviewing the import, merged and de-duplicated, one short sentence each. Drop notes that later pages resolved (for example "sizes not given on these pages" when sizes are now known, or "no variants yet" when variants exist).
Return every product by its exact name.`;

export const FINALISE_SCHEMA = obj({
  products: { type: "array", items: obj({ name: str, description: str }) },
  notes: strs,
});

export type CatalogueMeta = { title: string; brand: string; collection: string; year: string; category: string; manufacturer: string; manufacturer_country: string };

export type FoundVariant = { colour: string; style: string; codes: string[]; hex_hint: string; face: number; sample: number; sample_tiles_across: number; sample_tiles_down: number; rooms: number[] };
export type FoundProduct = {
  name: string; description: string; material_type: string; finishes: string[]; sizes: { size: string; thickness_mm: string; finish: string }[];
  slip_rating: string; edge_rating: string; origin: string; country_of_origin: string; brand: string; price: string; price_unit: string; packaging: string;
  certifications: string[]; sustainability_tags: string[]; rooms: number[]; variants: FoundVariant[];
};
