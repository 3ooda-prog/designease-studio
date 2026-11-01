import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";
import { loadSheets } from "@/lib/project";

// Signed drawing sheets are client documents: served only to people who can see the project.
export async function GET(_req: Request, ctx: RouteContext<"/api/sheets/[slug]/[code]">) {
  const { slug, code } = await ctx.params;
  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("id").eq("slug", slug).maybeSingle();
  if (!project) return new Response("Not found", { status: 404 });
  const sheet = (await loadSheets(slug)).find((s) => s.code === code);
  if (!sheet) return new Response("Not found", { status: 404 });
  const file = await readFile(path.join(process.cwd(), "private", "sheets", slug, sheet.file));
  return new Response(new Uint8Array(file), {
    headers: { "Content-Type": sheet.file.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "private, max-age=3600" },
  });
}
