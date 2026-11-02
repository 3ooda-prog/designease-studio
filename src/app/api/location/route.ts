import { createClient } from "@/lib/supabase/server";
import { parseLatLng } from "@/lib/geo";

// Turns a shared maps link into coordinates. Short links (maps.app.goo.gl) are followed hop by hop, and only to
// Google Maps hosts, so the server never fetches an arbitrary address on someone's behalf.
const HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]+|www\.google\.[a-z.]+|google\.[a-z.]+)$/i;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { url } = await req.json().catch(() => ({ url: "" }));
  const text = String(url ?? "").trim();
  let point = parseLatLng(text);
  let at = text;
  for (let hop = 0; !point && hop < 5; hop++) {
    let u: URL;
    try { u = new URL(at); } catch { break; }
    if (u.protocol !== "https:" || !HOSTS.test(u.hostname)) break;
    const r = await fetch(u, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 DesignEase" } }).catch(() => null);
    const next = r?.headers.get("location");
    if (!next) break;
    at = new URL(next, u).toString();
    point = parseLatLng(at);
  }
  if (!point) return Response.json({ error: "Couldn't find a location in that link. Paste a Google Maps link, or coordinates like 26.2160, 50.5889." }, { status: 422 });
  return Response.json({ ...point, url: text });
}
