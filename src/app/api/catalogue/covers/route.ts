import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { COVER_SCHEMA, COVER_SYSTEM, type CoverItem, type CoverVerdict } from "@/lib/coverPrompt";

export const maxDuration = 60;

// Admin-only: Claude looks at a small batch of cover pictures (sent as thumbnails) and says whether each is
// a flat close-up of the tile, a laid sample, a staged shot to crop, or something to reject.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
  if (profile?.role !== "admin") return Response.json({ error: "Admins only." }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet. Add ANTHROPIC_API_KEY to the server settings." }, { status: 503 });

  const { images } = (await request.json()) as { images: CoverItem[] };
  if (!images?.length) return Response.json({ pictures: [] });
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const im of images.slice(0, 16)) {
    content.push({ type: "text", text: `Picture #${im.id}, product "${im.name}"${im.layout ? `, sold as: ${im.layout}` : ""}:` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: im.jpeg } });
  }
  content.push({ type: "text", text: "Check every picture." });
  try {
    const message = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: COVER_SCHEMA } },
      system: COVER_SYSTEM,
      messages: [{ role: "user", content }],
    }).finalMessage();
    if (message.stop_reason !== "end_turn") return Response.json({ error: `The cover check stopped early (${message.stop_reason}).` }, { status: 502 });
    const out = JSON.parse(message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as { pictures: CoverVerdict[] };
    return Response.json(out);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: "Claude is busy. Wait a minute and try again." }, { status: 429 });
    if (e instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${e.status}: ${e.message}` }, { status: 502 });
    if (e instanceof SyntaxError) return Response.json({ error: "Claude's answer couldn't be read. Try again." }, { status: 502 });
    throw e;
  }
}
