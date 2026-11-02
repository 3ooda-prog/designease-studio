import Anthropic from "@anthropic-ai/sdk";
import { PDFDocument } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";

// Reads one uploaded project document with Claude: what it is, which phase it belongs to, its key facts, and any
// project details it settles (parcel, zone, plot area and outline...). Facts only fill fields that are still empty,
// so a person's entry or an earlier, better source is never overwritten.

const DOC_TYPES = ["deed", "survey", "oid", "brief", "concept", "arch", "cad", "struct", "permit", "benayat", "contract", "orders", "inspect", "paid", "snag", "ccapp", "other"] as const;
const PHASE_OF: Record<string, number> = { deed: 0, survey: 0, oid: 0, brief: 1, concept: 2, arch: 3, cad: 3, struct: 3, permit: 4, benayat: 4, contract: 5, orders: 5, inspect: 6, paid: 6, snag: 7, ccapp: 7 };

const SYSTEM = `You read documents uploaded to a home design and build project in Bahrain (title deeds, survey certificates, CPR/CR, Benayat building permit applications and permits, architectural and structural drawings, contracts, BOQs, inspection reports, receipts, snag lists, completion papers). Report only what the document shows; leave fields empty when it doesn't state them. Never guess.
- doc_type: deed (title deed), survey (survey/cadastral certificate or site plan), oid (owner ID, CPR or CR), brief, concept, arch (architectural plans/elevations), cad, struct, permit (building permit), benayat (Benayat application), contract, orders (BOQ, purchase orders), inspect, paid (payments, receipts), snag, ccapp (completion certificate application), other.
- title: a short name for the document as a person would file it, for example "Title deed 2026-TD-17272".
- summary: one sentence on what it establishes.
- facts: up to 8 label/value pairs worth showing on the project (zone, plot area, built-up area, permit number, dates, owner).
- project: the project details the document states. plot_area_m2 is the registered plot area. land_class is the zoning code with its name when given, e.g. "RA, private residential A".
- plot: only when the document prints the plot's boundary dimensions (a deed map or survey drawing). Give the corner points in metres in drawing order, starting at [0,0], x to the east and y to the south as drawn, from the printed side lengths; and for each side from the first point to the next, whether it faces a road, a neighbour or a shared wall, with its label (road number or parcel number). Empty lists when not printed.
- levels: finished floor levels in metres when elevations or sections print them (ground first), with storey heights.`;

const str = { type: "string" } as const, num = { type: "number" } as const;
const obj = (p: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(p), properties: p });
const SCHEMA = obj({
  doc_type: { type: "string", enum: DOC_TYPES }, title: str, summary: str,
  facts: { type: "array", items: obj({ label: str, value: str }) },
  project: obj({ parcel: str, block: str, area_name: str, road: str, plot_area_m2: num, land_class: str, owner: str, building_type: str, floors: num, built_up_area_m2: num, permit_number: str }),
  plot: obj({ points: { type: "array", items: { type: "array", items: num } }, sides: { type: "array", items: obj({ kind: { type: "string", enum: ["road", "neighbour", "shared"] }, label: str }) } }),
  levels: obj({ bases: { type: "array", items: num }, heights: { type: "array", items: num } }),
});
type Read = {
  doc_type: string; title: string; summary: string; facts: { label: string; value: string }[];
  project: { parcel: string; block: string; area_name: string; road: string; plot_area_m2: number; land_class: string; owner: string; building_type: string; floors: number; built_up_area_m2: number; permit_number: string };
  plot: { points: number[][]; sides: { kind: "road" | "neighbour" | "shared"; label: string }[] };
  levels: { bases: number[]; heights: number[] };
};

// Large documents are read in small parts so each request stays under the AI gateway's per-request limit and the
// host's 60-second function limit. Only the pages that matter are read: page 1 (cover, title block) plus pages whose
// text mentions the plot, zoning, levels or permits.
const SMALL = 3 * 1048576, PAGES_PER_PART = 2, MAX_PAGES = 6;
const KEYWORDS = /site plan|location|plot|parcel|block|road|setback|boundary|survey|area|zone|zoning|level|elevation|section|ffl|permit|benayat|owner|deed|built.?up|storey|floor plan|title/gi;

async function pageTexts(bytes: Buffer): Promise<string[] | null> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, disableFontFace: true }).promise;
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      out.push(tc.items.map((i) => ("str" in i ? i.str : "")).join(" "));
    }
    return out;
  } catch { return null; }
}

// Which pages to read, grouped into parts. Small documents are one part, read whole.
export async function planParts(bytes: Buffer): Promise<{ total: number; parts: number[][] }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  if (bytes.length <= SMALL && total <= PAGES_PER_PART * 2) return { total, parts: [[...Array(total).keys()]] };
  const texts = await pageTexts(bytes);
  let pages: number[];
  if (texts) {
    const score = texts.map((s, i) => ({ i, s: (s.match(KEYWORDS) ?? []).length }));
    pages = [0, ...score.filter((x) => x.i > 0 && x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i)].slice(0, MAX_PAGES).sort((a, b) => a - b);
    if (pages.length < 3) pages = [...new Set([...pages, 1, 2, 3].filter((i) => i < total))].slice(0, MAX_PAGES).sort((a, b) => a - b);
  } else pages = [...Array(Math.min(total, 4)).keys()];
  const parts: number[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_PART) parts.push(pages.slice(i, i + PAGES_PER_PART));
  return { total, parts };
}

async function extractPages(bytes: Buffer, pages: number[]) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  (await out.copyPages(src, pages)).forEach((p) => out.addPage(p));
  return Buffer.from(await out.save());
}

const tooBig = (e: unknown) => /input_tokens_exceeded|request size exceeds|too large|413/i.test(e instanceof Error ? e.message : String(e));

const PLACEHOLDER = /^(from the benayat file|zoning to confirm|location to add)/i;
const empty = (v: unknown) => v == null || v === "" || (typeof v === "string" && PLACEHOLDER.test(v));

export async function readDocument(supabase: SupabaseClient, documentId: string, part = 0) {
  const { data: doc } = await supabase.from("documents").select("id, project_id, title, storage_path, need_key").eq("id", documentId).maybeSingle();
  if (!doc?.storage_path) return { ok: false, error: "No file to read." };
  const name = doc.storage_path.split("/").pop() ?? "";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const media = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ["jpg", "jpeg"].includes(ext) ? "image/jpeg" : ext === "webp" ? "image/webp" : null;
  if (!media) {
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: "CAD files are kept for the drawings layer but can't be read as text yet." }).eq("id", doc.id);
    return { ok: false, error: "Not a PDF or image." };
  }
  const { data: blob, error: de } = await supabase.storage.from("documents").download(doc.storage_path);
  if (de || !blob) return { ok: false, error: de?.message ?? "Couldn't fetch the file." };
  const client = new Anthropic();
  const bytes = Buffer.from(await blob.arrayBuffer());
  const ask = async (content: Anthropic.Beta.BetaContentBlockParam): Promise<Read> => {
    const msg = await client.beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM, messages: [{ role: "user", content: [content, { type: "text", text: `File name: ${name}. Read this project document.` }] }],
    }).finalMessage();
    if (msg.stop_reason !== "end_turn") throw new Error(`Claude stopped early (${msg.stop_reason}).`);
    return JSON.parse(msg.content.flatMap((x) => (x.type === "text" ? [x.text] : [])).join(""));
  };
  const pdf = (buf: Buffer): Anthropic.Beta.BetaContentBlockParam => ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });

  let read: Read, parts = 1, note = "";
  try {
    if (media !== "application/pdf") {
      read = await ask({ type: "image", source: { type: "base64", media_type: media as "image/png" | "image/jpeg" | "image/webp", data: bytes.toString("base64") } });
    } else {
      const plan = await planParts(bytes);
      parts = plan.parts.length;
      const pages = plan.parts[Math.min(part, parts - 1)];
      const whole = parts === 1 && pages.length === plan.total;
      try {
        read = await ask(pdf(whole ? bytes : await extractPages(bytes, pages)));
      } catch (e) {
        if (!tooBig(e) || pages.length === 1) throw e;
        // still over the limit: read the part's pages one at a time and keep the first useful answer
        read = await ask(pdf(await extractPages(bytes, [pages[0]])));
        note = `Page ${pages[1] + 1} was too large to read and was skipped.`;
      }
      if (!whole) note = [`Read pages ${plan.parts.flat().map((p) => p + 1).join(", ")} of ${plan.total}, chosen for plot, zoning, levels and permit details.`, note].filter(Boolean).join(" ");
    }
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const error = tooBig(e) ? "Even a single page of this document is over the AI gateway's size limit for this account. Use your own Anthropic key in Netlify to lift it." : raw;
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: error }).eq("id", doc.id);
    return { ok: false, error };
  }
  const last = part >= parts - 1;

  // the document row: what it is, its phase, its facts (later parts add facts and fill gaps)
  const { data: prev } = await supabase.from("documents").select("extracted, facts").eq("id", doc.id).single();
  const first = part === 0 || !prev?.extracted;
  const prior = (prev?.extracted ?? null) as Read | null;
  const type = first ? (read.doc_type === "other" ? doc.need_key : read.doc_type) : (prior?.doc_type === "other" ? doc.need_key : prior?.doc_type ?? doc.need_key);
  const facts = [...((first ? [] : prev?.facts ?? []) as string[][]), ...read.facts.map((x) => [x.label, x.value])]
    .filter((x, i, all) => all.findIndex((y) => y[0].toLowerCase() === x[0].toLowerCase()) === i).slice(0, 12);
  await supabase.from("documents").update({
    ...(first ? { title: read.title || doc.title, ref: read.summary || name, need_key: type, phase: type && PHASE_OF[type] != null ? PHASE_OF[type] : undefined } : {}),
    facts: facts.length ? facts : null, status: "have", src: "upload",
    extracted: first ? read : { ...prior, ...read, title: prior?.title || read.title, doc_type: prior?.doc_type ?? read.doc_type },
    read_at: last ? new Date().toISOString() : null, read_error: note || null,
  }).eq("id", doc.id);

  // the project: fill only what is still empty
  const { data: project } = await supabase.from("projects").select("id, parcel, block, area, place, land_class, plot_area, site, model_mode").eq("id", doc.project_id).single();
  if (!project) return { ok: true, title: read.title, type, filled: [] as string[], part, parts, done: last };
  const patch: Record<string, unknown> = {};
  const r = read.project;
  if (r.parcel && empty(project.parcel)) patch.parcel = r.parcel;
  if (r.block && empty(project.block)) patch.block = r.block;
  if (r.area_name && empty(project.area)) patch.area = r.area_name;
  if ((r.area_name || r.block) && empty(project.place)) patch.place = [r.area_name, r.block && `block ${r.block}`, r.road && `road ${r.road}`].filter(Boolean).join(", ");
  if (r.land_class && empty(project.land_class)) patch.land_class = r.land_class;
  if (r.plot_area_m2 > 0 && empty(project.plot_area)) patch.plot_area = r.plot_area_m2;

  const site = (project.site ?? {}) as { plot?: number[][]; floors?: unknown[]; levels?: { bases: number[]; heights: number[]; slab: number } };
  const pts = read.plot.points.filter((p) => p.length === 2 && p.every(Number.isFinite));
  const layers: { layer: string; status: string; source: string; note: string | null }[] = [];
  if (pts.length >= 3 && !(site.plot && site.plot.length >= 3)) {
    const edges = pts.map((_, i) => ({ kind: read.plot.sides[i]?.kind ?? "neighbour", label: read.plot.sides[i]?.label || undefined }));
    patch.site = { ...site, plot: pts, edges, boundaryH: 2.1, levels: site.levels ?? { bases: [0.45], heights: [3.2], slab: 0.3 }, floors: site.floors ?? [], openings: [], balconies: [], landscape: {} };
    if (project.model_mode !== "Full model") patch.model_mode = "Land only";
    layers.push({ layer: "plot", status: "traced", source: read.title || name, note: "Traced from the document's printed dimensions. Check it before the client sees it." });
  }
  if (read.levels.bases.length && site.floors?.length) {
    patch.site = { ...(patch.site as object ?? site), levels: { bases: read.levels.bases, heights: read.levels.heights.length ? read.levels.heights : site.levels?.heights ?? [], slab: 0.3 } };
    layers.push({ layer: "levels", status: "traced", source: read.title || name, note: null });
  }
  if (r.land_class) layers.push({ layer: "zone", status: type === "benayat" || type === "permit" ? "confirmed" : "traced", source: read.title || name, note: r.land_class });
  if (Object.keys(patch).length) await supabase.from("projects").update(patch).eq("id", project.id);
  for (const l of layers) await supabase.from("project_layers").upsert({ project_id: project.id, ...l, updated_at: new Date().toISOString() }, { onConflict: "project_id,layer" });

  return { ok: true, title: read.title || prior?.title, type, filled: Object.keys(patch), part, parts, done: last };
}
