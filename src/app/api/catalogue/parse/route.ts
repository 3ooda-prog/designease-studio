import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { SCHEMA, SYSTEM } from "@/lib/cataloguePrompt";

export const maxDuration = 300;

// One call reads a batch of catalogue pages. Each page arrives as a rendered image with numbered boxes
// drawn over every picture on it, plus the page's text layer; Claude names the products and says which
// numbered picture is each product's surface swatch and which are its room scenes.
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
