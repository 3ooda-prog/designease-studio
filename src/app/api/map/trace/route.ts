import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { TRACE_SCHEMA as SCHEMA, TRACE_SYSTEM as SYSTEM } from "@/lib/tracePrompt";

export const maxDuration = 60;

// Traces one building's roof outline on a screenshot around the point the designer clicked (see tracePrompt.ts).

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet." }, { status: 503 });
  const { image, width, height, point } = (await req.json()) as { image: string; width: number; height: number; point: { x: number; y: number } };
  if (!image || !point) return Response.json({ error: "Send the screenshot and the point clicked." }, { status: 400 });
  try {
    const msg = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 8000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
        { type: "text", text: `The image is ${width} x ${height} pixels. The clicked point is at x=${Math.round(point.x)}, y=${Math.round(point.y)}. Trace the building there.` },
      ] }],
    }).finalMessage();
    if (msg.stop_reason !== "end_turn") return Response.json({ error: `Claude stopped early (${msg.stop_reason}).` }, { status: 502 });
    const out = JSON.parse(msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
    out.outline = (out.outline as number[][]).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (!out.found || out.outline.length < 3) return Response.json({ error: out.note || "Couldn't find a building at that point. Try clicking nearer its middle, or draw its corners." }, { status: 422 });
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
