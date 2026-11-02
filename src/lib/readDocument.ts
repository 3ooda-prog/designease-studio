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

const MAX_INLINE = 10 * 1048576;

// Copies leading pages into a new PDF until it nears MAX_INLINE.
async function firstPages(bytes: Buffer) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  let n = Math.max(1, Math.min(total, Math.floor((total * MAX_INLINE * 0.9) / bytes.length)));
  for (;;) {
    const out = await PDFDocument.create();
    (await out.copyPages(src, [...Array(n).keys()])).forEach((p) => out.addPage(p));
    const saved = Buffer.from(await out.save());
    if (saved.length <= MAX_INLINE || n === 1) return { bytes: saved, pages: n, total };
    n = Math.max(1, Math.floor(n * 0.7));
  }
}

const PLACEHOLDER = /^(from the benayat file|zoning to confirm|location to add)/i;
const empty = (v: unknown) => v == null || v === "" || (typeof v === "string" && PLACEHOLDER.test(v));

export async function readDocument(supabase: SupabaseClient, documentId: string) {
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
  let read: Read;
  let partial = "";
  try {
    // Big drawing sets are trimmed to their first pages: the cover, site plan and title blocks carry the key facts,
    // and a normal-sized request works everywhere (the host's AI gateway doesn't accept file uploads).
    let bytes = Buffer.from(await blob.arrayBuffer());
    if (media === "application/pdf" && bytes.length > MAX_INLINE) {
      const trimmed = await firstPages(bytes);
      partial = `Read the first ${trimmed.pages} of ${trimmed.total} pages (the file is ${Math.round(bytes.length / 1048576)} MB).`;
      bytes = trimmed.bytes;
    }
    const data = bytes.toString("base64");
    const file: Anthropic.Beta.BetaContentBlockParam = media === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: media as "image/png" | "image/jpeg" | "image/webp", data } };
    const msg = await client.beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM, messages: [{ role: "user", content: [file, { type: "text", text: `File name: ${name}. Read this project document.` }] }],
    }).finalMessage();
    if (msg.stop_reason !== "end_turn") throw new Error(`Claude stopped early (${msg.stop_reason}).`);
    read = JSON.parse(msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: error }).eq("id", doc.id);
    return { ok: false, error };
  }

  // the document row: what it is, its phase, its facts
  const type = read.doc_type === "other" ? doc.need_key : read.doc_type;
  await supabase.from("documents").update({
    title: read.title || doc.title, ref: read.summary || name, need_key: type, phase: type && PHASE_OF[type] != null ? PHASE_OF[type] : undefined,
    facts: read.facts.length ? read.facts.map((f) => [f.label, f.value]) : null, status: "have", src: "upload",
    extracted: read, read_at: new Date().toISOString(), read_error: partial || null,
  }).eq("id", doc.id);

  // the project: fill only what is still empty
  const { data: project } = await supabase.from("projects").select("id, parcel, block, area, place, land_class, plot_area, site, model_mode").eq("id", doc.project_id).single();
  if (!project) return { ok: true, title: read.title, type, filled: [] as string[] };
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

  return { ok: true, title: read.title, type, filled: Object.keys(patch) };
}
