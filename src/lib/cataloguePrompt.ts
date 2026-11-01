// Instructions and output schema for reading catalogue pages, shared by the parse route and its test script.
// The rules follow the catalogue-ingest skill (reference/designease-catalogue-ingest-skill.zip).

export const SYSTEM = `You read supplier product catalogues (tiles, slabs, mosaics, paint, sanitary) for DesignEase, a Bahrain interior design marketplace, and turn them into product rows.

What counts as a product:
- A product is anything the catalogue gives its own name block (its own name table or title page). Colourways are separate products.
- Fold into the parent product: sizes, thicknesses, finishes (polished/matt) and outdoor 20 mm versions.
- Decor, fluted or structured versions with their own name and swatch are their own product.

Reading:
- The text layer is often scrambled (interleaved letters, merged columns). Read names and specs from the page image; use the text only to confirm supplier codes and numbers.
- Never guess. Leave a field as an empty string or empty list when the catalogue doesn't state it. Price, stock, MOQ and lead time are almost never in a catalogue: leave them blank unless printed.
- Material type is the actual body (Porcelain, Ceramic, Natural marble), not the look; the look goes in the description.
- Certifications are real certifications only. ISO 10545 is a test standard: mention it in the description, not as a certification.
- Sizes use "x" not "×", in the catalogue's units as printed (for example 162x324 or 60x120).
- Price unit is "sqm" unless the catalogue says otherwise; for mosaics sold per sheet, say "sheet".

Description, in your own words (never copied marketing), 3 to 5 sentences: the look in plain words; body and finishes; the size to thickness map; uses, with any outdoor note; features with their scope (for example "antibacterial surface on 162x324 only"); key technical specs (PEI class, frost resistance, stain class). End with "Supplier codes: <size> <thickness>mm <finish>: CODE; ..." when codes are printed.

Pictures: each picture on a page has a number drawn in a box. For each product give the number of its surface picture (a close-up swatch of the material itself, the same kind of element for every product in the catalogue) and the numbers of room or pool scenes whose caption or layout names it. Use -1 when there is no surface picture. A scene that shows a product named in an earlier batch goes in more_images.

Report contradictions inside the catalogue (for example an intro that disagrees with a spec table) and anything a person must decide in notes, one short sentence each.`;

const str = { type: "string" } as const;
const strs = { type: "array", items: str } as const;
export const SCHEMA = {
  type: "object", additionalProperties: false, required: ["products", "more_images", "notes"],
  properties: {
    products: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["name", "description", "material_type", "finishes", "sizes", "slip_rating", "edge_rating", "origin", "country_of_origin", "brand", "price", "price_unit", "packaging", "shades", "certifications", "sustainability_tags", "surface_image", "room_images"],
        properties: {
          name: str, description: str, material_type: str, finishes: strs,
          sizes: { type: "array", items: { type: "object", additionalProperties: false, required: ["size", "thickness_mm", "finish", "code"], properties: { size: str, thickness_mm: str, finish: str, code: str } } },
          slip_rating: str, edge_rating: str, origin: str, country_of_origin: str, brand: str, price: str, price_unit: str, packaging: str,
          shades: strs, certifications: strs, sustainability_tags: strs, surface_image: { type: "integer" }, room_images: { type: "array", items: { type: "integer" } },
        },
      },
    },
    more_images: { type: "array", items: { type: "object", additionalProperties: false, required: ["product_name", "room_images"], properties: { product_name: str, room_images: { type: "array", items: { type: "integer" } } } } },
    notes: strs,
  },
};
