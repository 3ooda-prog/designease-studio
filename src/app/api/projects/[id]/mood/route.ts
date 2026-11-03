import { createClient } from "@/lib/supabase/server";

// Saves the mood board's versions (each finish of the brief adds one; a drafted brief paragraph updates the latest).
// Row-level security decides who may write: the studio, or a client who is a member of the project.
export async function POST(req: Request, ctx: RouteContext<"/api/projects/[id]/mood">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { versions } = (await req.json()) as { versions: { v: number }[] };
  if (!Array.isArray(versions) || !versions.length || versions.length > 50) return Response.json({ error: "Nothing to save." }, { status: 400 });
  if (JSON.stringify(versions).length > 8_000_000) return Response.json({ error: "The board is too large to save; remove some photos." }, { status: 413 });
  const rows = versions.filter((v) => Number.isInteger(v.v) && v.v > 0).map((v) => ({ project_id: id, version: v.v, data: v, created_by: user.id }));
  const { error } = await supabase.from("moodboards").upsert(rows, { onConflict: "project_id,version" });
  if (error) return Response.json({ error: error.message }, { status: 403 });
  return Response.json({ ok: true });
}
