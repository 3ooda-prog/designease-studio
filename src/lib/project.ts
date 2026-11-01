import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";

const FINISHES = ["Polished", "Glossy", "Honed", "Matte", "Textured"];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const bd = (n: number) => "BD " + Math.round(n).toLocaleString("en-US");

type Room = { r: [number, number, number, number] };
type Product = {
  id: string; serial_id: string; name: string; category: string; material_type: string | null; colour_family: string | null; country_of_origin: string | null;
  origin: string | null; finish: string[]; thickness_mm: number[]; size_options: string[]; price: number | null; price_status: string; uses: string[];
  anti_slip: boolean; images: string[] | null; render: { kind?: string; base?: string; vein?: number; veinCol?: string; tw?: number; th?: number; hex?: string };
};

// The prototype's catalogue row: [id,name,mat,color,origin,finish,thick,size,tw,th,rate,kind,base,vein,veinCol,uses,anti,priceStatus,surfacePhoto]
function catRow(p: Product) {
  const r = p.render ?? {};
  const fin = p.finish?.[0] === "Matt" ? "Matte" : p.finish?.[0];
  return [p.serial_id, p.name, p.material_type ?? "Tile", p.colour_family ?? "Grey", p.country_of_origin ?? p.origin ?? "Origin to confirm",
    FINISHES.includes(fin ?? "") ? fin : "Matte", p.thickness_mm?.[0] ?? 10, p.size_options?.[0] ?? "Size to confirm", r.tw ?? 0.6, r.th ?? 0.6,
    p.price ?? 0, r.kind ?? "plain", r.base ?? "#BDB8B0", r.vein ?? 0, r.veinCol ?? "", p.uses ?? [], p.anti_slip ? 1 : 0, p.price_status, p.images?.[0] ?? null];
}

export async function loadSheets(slug: string) {
  try {
    const raw = await readFile(path.join(process.cwd(), "private", "sheets", slug, "index.json"), "utf8");
    return JSON.parse(raw.replace(/^﻿/, "")) as { code: string; title: string; file: string }[];
  } catch { return []; }
}

export async function loadProject(slug: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: project } = await supabase.from("projects")
    .select("id, slug, code, name, place, parcel, land_class, plot_area, phase, stage_now, is_sample, model_mode, site, plan, note_3d, waste, built_pct, audits_done, audits_quota, start_date, duration_weeks, clients(name)")
    .eq("slug", slug).maybeSingle();
  if (!project) return null;

  const [{ data: cfg }, { data: docs }, { data: products }, { data: sels }, { data: miles }, { data: profile }] = await Promise.all([
    supabase.from("app_config").select("key, value").in("key", ["stages", "phases"]),
    supabase.from("documents").select("phase, title, ref, src, meta, facts, has_sheets, action, status, need_key").eq("project_id", project.id).order("created_at"),
    supabase.from("products").select("id, serial_id, name, category, material_type, colour_family, country_of_origin, origin, finish, thickness_mm, size_options, price, price_status, uses, anti_slip, images, render").eq("is_published", true).order("serial_id"),
    supabase.from("selections").select("zone_id, surface, value").eq("project_id", project.id),
    supabase.from("milestones").select("stage, name, amount_bhd, status, note").eq("project_id", project.id).order("stage"),
    supabase.from("profiles").select("full_name, role, studios(name)").eq("id", user!.id).maybeSingle(),
  ]);
  return buildProjectData({ user, project, cfg, docs, products, sels, miles, profile } as unknown as Rows);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Rows = { user: { email?: string } | null; project: any; cfg: any[] | null; docs: any[] | null; products: any[] | null; sels: any[] | null; miles: any[] | null; profile: any };

export async function buildProjectData({ user, project, cfg, docs, products, sels, miles, profile }: Rows) {
  const config = Object.fromEntries((cfg ?? []).map((r: any) => [r.key, r.value]));
  const all = (products ?? []) as Product[];
  const paints = all.filter((p) => p.category === "paint" && p.render?.hex).map((p) => [p.name, p.render.hex!]);
  const cat = all.filter((p) => p.category !== "paint" && p.uses?.some((u) => ["floor", "wall", "clad"].includes(u))).map(catRow);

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
    <div class="metric"><span>Design audits this month</span><b>${project.audits_done} of ${project.audits_quota}</b><small>${project.audits_done < project.audits_quota ? "Next visit after the inspection" : "All visits done"}</small></div>
  </div>
</section>`;

  const sheets = (await loadSheets(project.slug)).map((s) => ({ code: s.code, title: s.title, src: `/api/sheets/${project.slug}/${s.code}` }));
  const choices: Record<string, string> = {};
  (sels ?? []).forEach((s) => { if (s.value) choices[`${s.zone_id}:${s.surface}`] = s.value; });
  const productIds = Object.fromEntries(all.map((p) => [p.serial_id, p.id]));

  return {
    user, profile, project,
    studio: (profile?.studios as unknown as { name: string } | null)?.name ?? "DesignEase",
    stages: config.stages ?? [], phases: config.phases ?? [],
    engine: {
      stages: config.stages ?? [], phases: config.phases ?? [], paints, cat, plan, planCenter, weekLine, sheets, choices,
      waste: Number(project.waste ?? 0.1),
      site: { ...(project.site as object), name: project.name, stageNow: project.stage_now, phase: project.phase },
      docs: (docs ?? []).map((d) => ({ p: d.phase, t: d.title, ref: d.ref ?? "", src: d.src ?? (d.status === "have" ? "upload" : "pending"), meta: d.meta ?? undefined, facts: d.facts ?? undefined, sheets: d.has_sheets || undefined, action: d.action ?? undefined, status: d.status })),
    },
    markup: { name: project.name, statusHTML },
    productIds,
    hasPlan: rooms.length > 0,
    hasSite: Array.isArray((project.site as { plot?: unknown[] })?.plot) && ((project.site as { plot: unknown[] }).plot.length > 2),
  };
}
