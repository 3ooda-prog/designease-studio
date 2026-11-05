import { createClient } from "@/lib/supabase/server";

// Checks a title deed against the Survey and Land Registration Bureau through the QR code printed on it: the registry's
// record (deed number, parcel, area, location) is read from its public deed page and compared with what Claude read
// from the scan. The registry's parcel and area are the official ones, so they go onto the project. Owners' names on
// the registry page are not kept.
const HOST = "td.slrb.gov.bh";
const FIELDS = { deedNo: "QRDeedNumber", caseNo: "QRCaseNumber", propertyType: "QRPropertyType", parcel: "QRParcelNumber", location: "QRLocation", area: "QRPropertyArea", registrationType: "QRRegistrationType" } as const;

const unescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
const digits = (s?: string | null) => String(s ?? "").replace(/\D/g, "");

export async function POST(req: Request, ctx: RouteContext<"/api/documents/[id]/registry">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ ok: false, error: "Sign in first." }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role === "client") return Response.json({ ok: false, error: "Only the studio checks deeds." }, { status: 403 });

  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  let link: URL;
  try { link = new URL(String(url)); } catch { return Response.json({ ok: false, error: "That isn't a link." }, { status: 400 }); }
  if (link.protocol !== "https:" || link.hostname !== HOST || !/^\/DTD\/DTDV\.aspx$/i.test(link.pathname)) return Response.json({ ok: false, error: "That isn't a land registry deed link." }, { status: 400 });

  const { data: doc } = await supabase.from("documents").select("id, project_id, title, extracted").eq("id", id).maybeSingle();
  if (!doc) return Response.json({ ok: false, error: "Document not found." }, { status: 404 });

  let html = "";
  try {
    const r = await fetch(link, { signal: AbortSignal.timeout(20000), redirect: "error" });
    if (!r.ok) throw new Error(`The land registry answered ${r.status}.`);
    html = await r.text();
  } catch (e) {
    const error = e instanceof Error && /answered/.test(e.message) ? e.message : "The land registry didn't answer. Try again later.";
    await supabase.from("documents").update({ registry: { url: link.href, checkedAt: new Date().toISOString(), ok: false, error } }).eq("id", id);
    return Response.json({ ok: false, error }, { status: 502 });
  }
  const rec = Object.fromEntries(Object.entries(FIELDS).map(([k, span]) => {
    const m = html.match(new RegExp(`<span[^>]*id="${span}"[^>]*>([\\s\\S]*?)</span>`, "i"));
    return [k, m ? unescape(m[1].replace(/<[^>]+>/g, " ")) : ""];
  })) as Record<keyof typeof FIELDS, string>;
  if (!rec.deedNo && !rec.parcel) return Response.json({ ok: false, error: "The registry page didn't show a deed. The link may have expired." }, { status: 422 });

  // what Claude read from the scan, to compare
  const read = (doc.extracted ?? {}) as { title?: string; project?: { parcel?: string; plot_area_m2?: number }; facts?: { label: string; value: string }[] };
  const readText = [doc.title, read.title, ...(read.facts ?? []).map((f) => f.value)].join(" ");
  const area = Number(rec.area) || null;
  const matches = {
    deedNo: !!rec.deedNo && readText.includes(rec.deedNo),
    parcel: !!rec.parcel && digits(read.project?.parcel) === digits(rec.parcel),
    area: !!area && !!read.project?.plot_area_m2 && Math.abs(read.project.plot_area_m2 - area) < 0.5,
  };
  const [, , block] = rec.location.split(",").map((s) => s.trim());
  const registry = { url: link.href, checkedAt: new Date().toISOString(), ok: true, ...rec, area, block: block || null, matches, allMatch: matches.deedNo && matches.parcel && matches.area };
  await supabase.from("documents").update({ registry }).eq("id", id);

  // the registry's parcel and area are the official record for the project
  const { data: p } = await supabase.from("projects").select("parcel, plot_area, block").eq("id", doc.project_id).maybeSingle();
  const patch: Record<string, unknown> = {};
  if (rec.parcel && p?.parcel !== rec.parcel) patch.parcel = rec.parcel;
  if (area && Math.abs(Number(p?.plot_area ?? 0) - area) > 0.05) patch.plot_area = area;
  if (block && !p?.block) patch.block = block;
  if (Object.keys(patch).length) await supabase.from("projects").update(patch).eq("id", doc.project_id);

  const summary = registry.allMatch
    ? `Matches the land registry: deed ${rec.deedNo}, parcel ${rec.parcel}, ${rec.area} m².`
    : `Checked with the land registry: deed ${rec.deedNo}, parcel ${rec.parcel}, ${rec.area} m². ${[!matches.deedNo && "The deed number", !matches.parcel && "the parcel", !matches.area && "the area"].filter(Boolean).join(", ").replace(/^t/, "T")} read from the scan differ${[matches.deedNo, matches.parcel, matches.area].filter((m) => !m).length === 1 ? "s" : ""}; the registry's figures are used.`;
  return Response.json({ ok: true, matches: registry.allMatch, summary });
}
