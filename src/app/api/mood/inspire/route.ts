import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

// Reads a client's inspiration pictures and suggests, from the mood board's own lists, the styles, feel, materials
// and palette they point to. The board shows these as suggestions; the studio decides whether to use them.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet." }, { status: 503 });
  const { photos, options } = (await req.json()) as { photos: string[]; options: { styles: [string, string][]; mats: [string, string][]; feel: string[] } };
  const pics = (photos ?? []).filter((u) => /^data:image\/(jpeg|png|webp|gif);base64,/.test(u)).slice(0, 12);
  if (!pics.length) return Response.json({ error: "Add some pictures first." }, { status: 400 });
  const schema = {
    type: "object", additionalProperties: false, required: ["styles", "feel", "mats", "palette", "note"],
    properties: {
      styles: { type: "array", items: { type: "string", enum: options.styles.map((s) => s[0]) } },
      feel: { type: "array", items: { type: "string", enum: options.feel } },
      mats: { type: "array", items: { type: "string", enum: options.mats.map((m) => m[0]) } },
      palette: { type: "array", items: { type: "string" } },
      note: { type: "string" },
    },
  };
  try {
    const msg = await new Anthropic().beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 2000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      system: `You help an interior design studio in Bahrain read a client's inspiration pictures for their mood board. Look at what the pictures share, not at any one of them. Choose only from the lists given: up to two styles, up to three feel words, up to four materials that clearly appear. Give a palette of exactly five colours as #RRGGBB, light to dark, drawn from the pictures. In note, one sentence in plain words on what ties the pictures together (for example "Soft arches, pale stone and warm wood throughout"). Styles: ${options.styles.map(([id, n]) => `${id} = ${n}`).join("; ")}. Materials: ${options.mats.map(([id, n]) => `${id} = ${n}`).join("; ")}.`,
      messages: [{ role: "user", content: [
        ...pics.map((u) => { const [, media, data] = u.match(/^data:(image\/[a-z]+);base64,(.*)$/)!; return { type: "image" as const, source: { type: "base64" as const, media_type: media as "image/jpeg", data } }; }),
        { type: "text", text: `These are the client's ${pics.length} inspiration pictures. What do they point to?` },
      ] }],
    }).finalMessage();
    const out = JSON.parse(msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
    out.palette = (out.palette as string[]).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((c) => c.toUpperCase());
    if (out.palette.length !== 5) out.palette = [];
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
