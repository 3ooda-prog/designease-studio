import { readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { colourFamily } from "@/lib/ingest";
import { borrowFrom, isCloseUp, type Variant } from "@/lib/variants";

const FINISHES = ["Polished", "Glossy", "Honed", "Matte", "Textured"];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const bd = (n: number) => "BD " + Math.round(n).toLocaleString("en-US");

type Room = { r: [number, number, number, number] };
export type Product = {
  id: string; serial_id: string; name: string; category: string; material_type: string | null; colour_family: string | null; country_of_origin: string | null;
  origin: string | null; finish: string[]; thickness_mm: number[]; size_options: string[]; price: number | null; price_status: string; uses: string[];
  anti_slip: boolean; images: string[] | null; variants: unknown[] | null; render: { kind?: string; base?: string; vein?: number; veinCol?: string; tw?: number; th?: number; hex?: string };
};

// The prototype's catalogue row, extended:
// [id,name,mat,color,origin,finish,thick,size,tw,th,rate,kind,base,vein,veinCol,uses,anti,priceStatus,face,sample,sampleTiles]
// face/sample are picture URLs; a "url#HEX" face means another colour's photo recoloured to HEX.
// A product with colour variants becomes one row per variant, so each colour can be chosen on the plan.
export function catRows(p: Product) {
  const r = p.render ?? {};
  const fin = p.finish?.[0] === "Matt" ? "Matte" : p.finish?.[0];
  const row = (id: string, name: string, hex: string | null, face: string | null, sample: string | null, tiles: [number, number] | null) =>
    [id, name, materialName(p.material_type), (hex ? colourFamily(hex) : p.colour_family) ?? "Grey", p.country_of_origin ?? p.origin ?? "Origin to confirm",
      FINISHES.includes(fin ?? "") ? fin : "Matte", p.thickness_mm?.[0] ?? 10, p.size_options?.[0] ?? "Size to confirm", r.tw ?? 0.6, r.th ?? 0.6,
      p.price ?? 0, r.kind ?? "plain", hex ?? r.base ?? "#BDB8B0", r.vein ?? 0, r.veinCol ?? "", p.uses ?? [], p.anti_slip ? 1 : 0, p.price_status, face, sample, tiles];
  const vs = (p.variants ?? []) as Variant[];
  if (!vs.length) return [row(p.serial_id, p.name, null, p.images?.find(isCloseUp) ?? null, null, null)];
  return vs.map((v) => {
    const lend = borrowFrom(v, vs);
    const face = v.face ?? (lend && v.hex ? `${lend.face ?? lend.sample}#${v.hex}` : null);
    return row(`${p.serial_id}~${v.key}`, `${p.name} ${v.colour}${/^plain$/i.test(v.style) ? "" : ` ${v.style.toLowerCase()}`}`, v.hex, face, v.sample_tiles ? v.sample : null, v.sample_tiles);
  });
}

export async function loadSheets(slug: string) {
  try {
    const raw = await readFile(path.join(process.cwd(), "private", "sheets", slug, "index.json"), "utf8");
    return JSON.parse(raw.replace(/^﻿/, "")) as { code: string; title: string; file: string }[];
  } catch { return []; }
}

// Until a survey or drawings arrive the 3D shows an estimated plot instead of an empty canvas: square from the
// registered plot area when known, else a typical 20 x 25 m villa plot. The page labels it as estimated.
// An interior project before its floor plan is read: one open space of the stated floor area (40 m² when none is
// given), a little wider than deep as most shop and flat units are, so the space and its editors work from day one.
function estimatedSpace(area: number | null, unit: string | null) {
  const a = Number(area) > 4 ? Number(area) : 40;
  const w = Math.round(Math.sqrt(a * 1.5) * 10) / 10, d = Math.round((a / w) * 10) / 10;
  return { area: a, plan: { G: { name: "Ground floor", level: "+0.00", rooms: [{ r: [0, w, 0, d] as [number, number, number, number], id: "space", name: unit ? `Shop ${unit}` : "The space", type: "retail", group: unit ?? "The space", enclosed: false }] } } };
}

function estimatedSite(area: number | null) {
  const a = area && area > 50 ? area : 500, w = a === 500 && !area ? 20 : Math.sqrt(a), d = a / w;
  const r = (n: number) => Math.round(n * 10) / 10;
  return { plot: [[0, 0], [r(w), 0], [r(w), r(d)], [0, r(d)]], edges: [{ kind: "road" }, { kind: "neighbour" }, { kind: "neighbour" }, { kind: "neighbour" }],
    boundaryH: 2.1, levels: { bases: [0.45], heights: [3.2], slab: 0.3 }, floors: [], openings: [], balconies: [], landscape: {}, estimated: true, fromArea: !!area };
}

export async function loadProject(slug: string) {
  await connection(); // the week counter reads today's date, so this page renders per request
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: project } = await supabase.from("projects")
    .select("id, slug, code, name, place, parcel, land_class, plot_area, phase, stage_now, is_sample, model_mode, site, plan, note_3d, waste, built_pct, audits_done, audits_quota, start_date, duration_weeks, scope, unit, maps_url, location, context, clients(name)")
    .eq("slug", slug).maybeSingle();
  if (!project) return null;

  const [{ data: cfg }, { data: docs }, { data: sels }, { data: miles }, { data: profile }, starter, own, paints, { count: marketTotal }] = await Promise.all([
    supabase.from("app_config").select("key, value").in("key", ["stages", "phases"]),
    supabase.from("documents").select("id, phase, title, ref, src, meta, facts, has_sheets, action, status, need_key, storage_path, read_at, read_error").eq("project_id", project.id).order("created_at"),
    supabase.from("selections").select("zone_id, surface, value").eq("project_id", project.id),
    supabase.from("milestones").select("stage, name, amount_bhd, status, note").eq("project_id", project.id).order("stage"),
    supabase.from("profiles").select("full_name, role, studios(name)").eq("id", user!.id).maybeSingle(),
    // the marketplace can hold thousands of products: the plan gets a varied starter set and searches the rest
    supabase.rpc("starter_products", { lim: STARTER }).select(CAT_FIELDS),
    // products this project's design pack specified that are still being sourced
    supabase.from("products").select(CAT_FIELDS).eq("project_id", project.id),
    supabase.from("products").select(CAT_FIELDS).eq("is_published", true).eq("category", "paint"),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("is_published", true).neq("category", "paint"),
  ]);
  // every product already chosen somewhere in this project, wherever it sits in the marketplace
  const chosen = [...new Set((sels ?? []).filter((s) => s.surface !== "paint" && s.value && !s.value.startsWith("#")).map((s) => String(s.value).split("~")[0]))];
  const picked = chosen.length ? (await supabase.from("products").select(CAT_FIELDS).in("serial_id", chosen)).data ?? [] : [];
  const byId = new Map([...((starter.data ?? []) as unknown as Product[]), ...(own.data ?? []), ...(paints.data ?? []), ...picked].map((p) => [(p as { id: string }).id, p]));
  const products = [...byId.values()];
  return buildProjectData({ user, project, cfg, docs, products, sels, miles, profile, marketTotal: marketTotal ?? products.length } as unknown as Rows);
}

const STARTER = 150;
export const CAT_FIELDS = "id, serial_id, name, category, material_type, colour_family, country_of_origin, origin, finish, thickness_mm, size_options, price, price_status, uses, anti_slip, images, variants, render";

/* eslint-disable @typescript-eslint/no-explicit-any */
// One button per storey of this project, lowest first, named as drawn ("Ground", "Mezzanine"); none for one storey.
function floorButtons(plan: Record<string, { name?: string; level?: string; rooms: Room[] }>) {
  const lv = (s?: string) => parseFloat((s ?? "").replace(/[^\d.+-]/g, "")) || 0;
  const fl = Object.entries(plan).filter(([, f]) => f.rooms?.length).sort((a, b) => lv(a[1].level) - lv(b[1].level));
  if (fl.length < 2) return "";
  return fl.map(([k, f], i) => `<button type="button" data-f="${esc(k)}" aria-pressed="${i === 0}">${esc((f.name ?? k).replace(/\s+floor$/i, ""))}</button>`).join("");
}

// where the finishes plan's rooms came from: checked by the studio, traced from uploaded plans, or the signed set
function planNote(from?: string) {
  if (from === "hand") return "Rooms as checked by the studio in the room list.";
  if (from === "zoning") return "Zoning v1, indicative: the blocks agreed in the discovery meeting, a starting point for the first 2Ds.";
  if (from) return "Rooms traced by Claude from the uploaded floor plans.";
  return "Rooms traced from signed drawings A-02 to A-04.";
}
// catalogues spell the same body three ways; the filter shows one
function materialName(m: string | null) {
  if (!m) return "Tile";
  if (/gres|white.?body/i.test(m) && /white/i.test(m)) return "Gres (white body)";
  return m;
}

type Rows = { user: { email?: string } | null; project: any; cfg: any[] | null; docs: any[] | null; products: any[] | null; sels: any[] | null; miles: any[] | null; profile: any; marketTotal?: number };

export async function buildProjectData({ user, project, cfg, docs, products, sels, miles, profile, marketTotal }: Rows) {
  const config = Object.fromEntries((cfg ?? []).map((r: any) => [r.key, r.value]));
  const all = (products ?? []) as Product[];
  const paints = all.filter((p) => p.category === "paint" && p.render?.hex).map((p) => [p.name, p.render.hex!]);
  const cat = all.filter((p) => p.category !== "paint" && p.uses?.some((u) => ["floor", "wall", "clad"].includes(u))).flatMap(catRows);

  const plan = (project.plan ?? {}) as Record<string, { rooms: Room[] }>;
  const rooms = Object.values(plan).flatMap((f) => f.rooms ?? []);
  const planCenter = rooms.length
    ? [(Math.min(...rooms.map((r) => r.r[0])) + Math.max(...rooms.map((r) => r.r[1]))) / 2, (Math.min(...rooms.map((r) => r.r[2])) + Math.max(...rooms.map((r) => r.r[3]))) / 2]
    : [0, 0];

  let weekLine = "Today";
  if (project.start_date) {
    const wk = Math.max(1, Math.floor((Date.now() - new Date(project.start_date).getTime()) / (7 * 864e5)) + 1);
    weekLine = `Today, week ${wk}${project.duration_weeks ? ` of ${project.duration_weeks}` : ""}`;
  }

  const released = (miles ?? []).filter((m) => m.status === "released");
  const held = (miles ?? []).filter((m) => m.status === "held");
  const sum = (ms: { amount_bhd: number | null }[]) => ms.reduce((n, m) => n + Number(m.amount_bhd ?? 0), 0);
  const statusHTML = `<section class="status" aria-label="Project status">
  <div class="wrap">
    <div class="metric"><span>Built</span><b>${Math.round(project.built_pct)}%</b><div class="meter" aria-hidden="true"><i style="width:${Math.round(project.built_pct)}%"></i></div></div>
    <div class="metric"><span>Released to contractor</span><b>${bd(sum(released))}</b><small>${esc(released.map((m) => m.note ?? m.name).join(", ") || "Nothing released yet")}</small></div>
    <div class="metric"><span>Held for inspection</span><b${held.length ? ' class="warn"' : ""}>${bd(sum(held))}</b><small>${esc(held.map((m) => m.note ?? m.name).join(", ") || "Nothing held")}</small></div>
    <div class="metric"><span>Design audits this month</span><b>${project.audits_quota ? `${project.audits_done} of ${project.audits_quota}` : "None booked"}</b><small>${!project.audits_quota ? "Visits are booked once construction starts" : project.audits_done < project.audits_quota ? "Next visit after the inspection" : "All visits done"}</small></div>
  </div>
</section>`;

  const sheets = (await loadSheets(project.slug)).map((s) => ({ code: s.code, title: s.title, src: `/api/sheets/${project.slug}/${s.code}` }));
  const choices: Record<string, string> = {};
  (sels ?? []).forEach((s) => { if (s.value) choices[`${s.zone_id}:${s.surface}`] = s.value; });
  const productIds = Object.fromEntries(all.flatMap((p) => [[p.serial_id, p.id], ...((p.variants ?? []) as Variant[]).map((v) => [`${p.serial_id}~${v.key}`, p.id])]));

  return {
    user, profile, project,
    studio: (profile?.studios as unknown as { name: string } | null)?.name ?? "DesignEase",
    stages: config.stages ?? [], phases: config.phases ?? [],
    engine: {
      stages: config.stages ?? [], phases: config.phases ?? [], paints, cat, plan, planCenter, weekLine, sheets, choices, marketTotal: marketTotal ?? cat.length,
      waste: Number(project.waste ?? 0.1),
      site: { ...(project.site as object), name: project.name, stageNow: project.stage_now, phase: project.phase },
      docs: (docs ?? []).filter((d) => project.is_sample || d.status !== "example").map((d) => ({ p: d.phase, t: d.title, ref: d.ref ?? "", src: d.src ?? (d.status === "have" ? "upload" : "pending"), meta: d.meta ?? undefined, facts: d.facts ?? undefined, sheets: d.has_sheets || undefined, action: d.action ?? undefined, status: d.status, id: d.storage_path ? d.id : undefined, url: d.storage_path ? `/api/documents/${d.id}` : undefined })),
    },
    markup: { name: project.name, statusHTML, floorsHTML: floorButtons(plan), planNote: planNote((project.site as { planFrom?: string } | null)?.planFrom) },
    productIds,
    hasPlan: rooms.length > 0,
    hasSite: Array.isArray((project.site as { plot?: unknown[] })?.plot) && ((project.site as { plot: unknown[] }).plot.length > 2),
    estimatedSite: estimatedSite(project.plot_area),
    estimatedSpace: project.scope === "interior" && rooms.length === 0 ? estimatedSpace(project.plot_area, project.unit) : null,
    // documents with a file that can be read again (to re-pick pages, or after a better reading arrives)
    readableDocs: (docs ?? []).filter((d: any) => d.storage_path && /.(pdf|png|jpe?g|webp)$/i.test(d.storage_path)).map((d: any) => ({ id: d.id as string, title: (d.title as string) || "Document" })),
    unreadDocs: (docs ?? []).filter((d: any) => d.storage_path && (!d.read_at || /too large|limit|skipped|error|stopped|failed|^\d{3} /i.test(d.read_error ?? ""))).map((d: any) => d.id as string),
  };
}
