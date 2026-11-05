import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Opens an uploaded project document: the row is only visible to people who can see the project,
// and the file is handed over as a short-lived signed link from private storage.
export async function GET(req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", id).maybeSingle();
  if (!doc?.storage_path) return new Response("Not found", { status: 404 });
  // ?file=1 hands the bytes over from here, for the page itself to read (the deed's QR code)
  if (new URL(req.url).searchParams.get("file")) {
    const { data: file, error } = await supabase.storage.from("documents").download(doc.storage_path);
    if (error || !file) return new Response("Couldn't open this document.", { status: 500 });
    return new Response(file, { headers: { "content-type": file.type || "application/octet-stream", "cache-control": "private, no-store" } });
  }
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(doc.storage_path, 120);
  if (error || !data) return new Response("Couldn't open this document.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
