import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

// Drafts the mood board's brief paragraph in the studio's voice from the facts the board gathered.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet." }, { status: 503 });
  const { prompt } = (await req.json()) as { prompt: string };
  if (!prompt || prompt.length > 8000) return Response.json({ error: "Nothing to draft from." }, { status: 400 });
  try {
    const msg = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 1200, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "low" }, messages: [{ role: "user", content: prompt }],
    }).finalMessage();
    return Response.json({ text: msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim() });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
