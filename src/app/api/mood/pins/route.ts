import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

// Brings Pinterest pictures into a mood board without a Pinterest account: a pin's page names its picture, and a
// public board publishes a feed of its pins. Only Pinterest's own addresses are ever fetched.
const PAGE = /^(?:[a-z]{2,3}\.)?pinterest\.[a-z.]+$|^pin\.it$/i, IMG = /^i\.pinimg\.com$/i, WIDGET = /^widgets\.pinterest\.com$/i;
const UA = { "user-agent": "Mozilla/5.0 (compatible; DesignEase-Studio/1.0)" };

async function get(url: string, hosts: RegExp, hops = 4): Promise<Response | null> {
  let at = url;
  for (let i = 0; i <= hops; i++) {
    let u: URL;
    try { u = new URL(at); } catch { return null; }
    if (u.protocol !== "https:" || !hosts.test(u.hostname)) return null;
    const r = await fetch(u, { redirect: "manual", headers: UA, signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!r) return null;
    const next = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!next) return r.ok ? r : null;
    at = new URL(next, u).toString();
  }
  return null;
}
// the smaller rendition Pinterest serves for every pin: plenty for a board, a fraction of the original's size
const small = (u: string) => u.replace(/\/(originals|736x|564x|236x|170x)\//, "/474x/");

async function pinImages(link: string, max: number): Promise<string[]> {
  const u = new URL(link);
  const parts = u.pathname.split("/").filter(Boolean);
  // a board: /user/board/ (not a pin, search or idea page)
  if (PAGE.test(u.hostname) && u.hostname !== "pin.it" && parts.length === 2 && !["pin", "search", "ideas", "today"].includes(parts[0])) {
    const r = await get(`https://${u.hostname}/${parts[0]}/${parts[1]}.rss`, PAGE);
    if (!r) return [];
    const xml = await r.text();
    return [...xml.matchAll(/https:\/\/i\.pinimg\.com\/[^"'\s<>&]+\.(?:jpg|jpeg|png|webp)/gi)].map((m) => small(m[0])).filter((x, i, a) => a.indexOf(x) === i).slice(0, max);
  }
  // a pin (or a pin.it short link to one): follow the link to the pin, then ask Pinterest's embed widget for its
  // picture; the pin page itself draws the picture in the browser, so it only helps as a last resort
  const r = await get(link, PAGE);
  if (!r) return [];
  const id = r.url.match(/\/pin\/(\d+)/)?.[1] ?? link.match(/\/pin\/(\d+)/)?.[1];
  if (id) {
    const w = await get(`https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${id}`, WIDGET);
    const j = w ? await w.json().catch(() => null) : null;
    const imgs = j?.data?.[0]?.images as Record<string, { url: string; width: number }> | undefined;
    const best = imgs && (imgs["564x"] ?? imgs["474x"] ?? imgs["237x"] ?? Object.values(imgs)[0]);
    if (best?.url) return [small(best.url)];
  }
  const html = await r.text();
  const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? html.match(/https:\/\/i\.pinimg\.com\/originals\/[^"'\s<>]+/i)?.[0];
  return og ? [small(og)] : [];
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { text, max } = (await req.json()) as { text: string; max: number };
  const links = [...new Set(String(text ?? "").match(/https?:\/\/[^\s,]+/g) ?? [])].slice(0, 12);
  const room = Math.max(0, Math.min(12, Number(max) || 12));
  if (!links.length) return Response.json({ images: [], message: "Paste a Pinterest pin or board link first." });
  const found: string[] = [], skipped: string[] = [];
  for (const l of links) {
    if (found.length >= room) break;
    try { const imgs = await pinImages(l, room - found.length); if (imgs.length) found.push(...imgs); else skipped.push(l); } catch { skipped.push(l); }
  }
  // pictures come back inline so the board can read their colours and keep them with the saved version
  const images: string[] = [];
  for (const u of found.slice(0, room)) {
    const r = await get(u, IMG, 1);
    if (!r) continue;
    const type = r.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) continue;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1_500_000) continue;
    images.push(`data:${type};base64,${buf.toString("base64")}`);
  }
  const message = images.length
    ? `Added ${images.length} picture${images.length > 1 ? "s" : ""} from Pinterest.${skipped.length ? ` ${skipped.length} link${skipped.length > 1 ? "s" : ""} couldn't be read (private boards and Instagram can't be opened).` : ""}`
    : "Couldn't bring in pictures from those links. Boards must be public, and Instagram links can't be opened. Save the pictures and add them as photos instead.";
  return Response.json({ images, message });
}
