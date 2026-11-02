import Anthropic from "@anthropic-ai/sdk";
import { FINALISE_SCHEMA, FINALISE_SYSTEM, SCHEMA, SYSTEM, type FoundProduct } from "@/lib/cataloguePrompt";

export type ParseBody = { mode?: "pages"; pages: Page[]; known: string[]; catalogue: string; focus?: string } | { mode: "finalise"; products: FoundProduct[]; notes: string[]; catalogue: string };

export function handleParse(body: ParseBody) {
  return body.mode === "finalise" ? finalise(body) : parsePages(body);
}

// Text only: rewrites descriptions from the merged facts and keeps the notes that still apply.
async function finalise({ products, notes, catalogue }: { products: FoundProduct[]; notes: string[]; catalogue: string }): Promise<Response> {
  const facts = products.map((p) => ({ ...p, variants: p.variants.map((v) => ({ colour: v.colour, style: v.style, codes: v.codes })), rooms: undefined }));
  try {
    const message = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 32000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: FINALISE_SCHEMA } },
      system: FINALISE_SYSTEM,
      messages: [{ role: "user", content: `Catalogue: ${catalogue || "untitled"}.\nProducts:\n${JSON.stringify(facts)}\nNotes from the batches:\n${notes.map((n) => `- ${n}`).join("\n")}` }],
    }).finalMessage();
    if (message.stop_reason !== "end_turn") return Response.json({ error: `Final pass stopped early (${message.stop_reason}).` }, { status: 502 });
    return Response.json(JSON.parse(message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")));
  } catch (e) {
    if (e instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${e.status}: ${e.message}` }, { status: 502 });
    throw e;
  }
}

// One call reads a batch of catalogue pages. Each page arrives as a rendered image with numbered boxes
// drawn over every picture on it, plus the page's text layer; Claude returns products with their colour
// variants and says which numbered picture is each colour's close-up, laid sample and room scene.
export type Page = { page: number; jpeg: string; text: string; pictures: { id: number; w: number; h: number }[] };

export async function parsePages({ pages, known, catalogue, focus }: { pages: Page[]; known: string[]; catalogue: string; focus?: string }): Promise<Response> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [{
    type: "text",
    text: `Catalogue: ${catalogue || "untitled"}. Pages ${pages[0]?.page}-${pages.at(-1)?.page}.` +
      (known.length ? ` Products already found in earlier pages: ${known.join("; ")}.` : ""),
  }];
  for (const p of pages) {
    content.push({ type: "text", text: `Page ${p.page}. Pictures: ${p.pictures.map((x) => `#${x.id} (${x.w}x${x.h}px)`).join(", ") || "none"}.\nText layer:\n${p.text.slice(0, 6000)}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.jpeg } });
  }
  content.push({ type: "text", text: focus ? `${focus} Return only these products, with their pictures.` : "List the products on these pages." });

  try {
    const message = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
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
