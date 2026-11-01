import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

// One call reads a batch of catalogue pages. Each page arrives as a rendered image with numbered boxes
// drawn over every picture on it, plus the page's text layer; Claude names the products and says which
// numbered picture is each product's surface swatch and which are its room scenes.
const SYSTEM = `You read supplier product catalogues (tiles, slabs, mosaics, paint, sanitary) for DesignEase, a Bahrain interior design marketplace, and turn them into product rows.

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
const SCHEMA = {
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

type Page = { page: number; jpeg: string; text: string; pictures: { id: number; w: number; h: number }[] };

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
  if (profile?.role !== "admin") return Response.json({ error: "Admins only." }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet. Add ANTHROPIC_API_KEY to the server settings." }, { status: 503 });

  const { pages, known, catalogue } = (await request.json()) as { pages: Page[]; known: string[]; catalogue: string };
  const content: Anthropic.Beta.BetaContentBlockParam[] = [{
    type: "text",
    text: `Catalogue: ${catalogue || "untitled"}. Pages ${pages[0]?.page}-${pages.at(-1)?.page}.` +
      (known.length ? ` Products already found in earlier pages: ${known.join("; ")}.` : ""),
  }];
  for (const p of pages) {
    content.push({ type: "text", text: `Page ${p.page}. Pictures: ${p.pictures.map((x) => `#${x.id} (${x.w}x${x.h}px)`).join(", ") || "none"}.\nText layer:\n${p.text.slice(0, 6000)}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.jpeg } });
  }
  content.push({ type: "text", text: "List the products on these pages." });

  const client = new Anthropic();
  try {
    const message = await client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    }).finalMessage();

    if (message.stop_reason === "refusal") return Response.json({ error: "Claude declined to read these pages." }, { status: 422 });
    if (message.stop_reason === "max_tokens") return Response.json({ error: "These pages produced too much text. Try again; the batch will be split." }, { status: 413 });
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return Response.json(JSON.parse(text));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: "Claude is busy. Wait a minute and try again." }, { status: 429 });
    if (e instanceof Anthropic.AuthenticationError) return Response.json({ error: "The Claude API key was rejected." }, { status: 502 });
    if (e instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${e.status}: ${e.message}` }, { status: 502 });
    if (e instanceof SyntaxError) return Response.json({ error: "Claude's answer couldn't be read. Try again." }, { status: 502 });
    throw e;
  }
}
