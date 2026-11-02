import { createClient } from "@/lib/supabase/server";
import { handleParse, type ParseBody } from "@/lib/parsePages";

export const maxDuration = 300;

// Admin-only: reads a batch of catalogue pages with Claude.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
  if (profile?.role !== "admin") return Response.json({ error: "Admins only." }, { status: 403 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "The Claude API key isn't set up yet. Add ANTHROPIC_API_KEY to the server settings." }, { status: 503 });
  return handleParse((await request.json()) as ParseBody);
}
