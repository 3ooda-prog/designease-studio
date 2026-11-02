import { createClient } from "@/lib/supabase/server";
import { readDocument } from "@/lib/readDocument";

export const maxDuration = 300;

// Reads one uploaded document with Claude and fills the project's empty details from it.
// Row-level security decides access: only people who can edit the project can update it.
export async function POST(req: Request, ctx: RouteContext<"/api/documents/[id]/read">) {
  const { id } = await ctx.params;
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ ok: false, error: "The Claude API key isn't set up yet." }, { status: 503 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ ok: false, error: "Sign in first." }, { status: 401 });
  try {
    const part = Math.max(0, Number(new URL(req.url).searchParams.get("part")) || 0);
    const pages = req.headers.get("content-type")?.includes("json") ? await req.json().catch(() => null) : null;
    const result = await readDocument(supabase, id, part, pages);
    return Response.json(result, { status: result.ok ? 200 : 422 });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: error }).eq("id", id);
    return Response.json({ ok: false, error }, { status: 500 });
  }
}
