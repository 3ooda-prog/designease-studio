import Anthropic from "@anthropic-ai/sdk";
import { PDFDocument } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { choosePages } from "@/lib/pagePick";
import { massing, ROOM_TYPES } from "@/lib/rooms";
import { alignStoreys, fitPlot } from "@/lib/fitPlot";
import { snapStoreys, buildingFrom, composeFacade, storeyLevels, garageToRoad, type Block, type ElevationRead, type FacadeOpening } from "@/lib/cleanPlan";
import { onWall, newId, type InteriorSetup, type Opening, type OpeningKind } from "@/lib/openings";
import { applyFinishes, earlierNote, finishesContext, marketShortlist, mergeFinishes, FINISH_DOCS, FINISHES_SYSTEM, FINISHES_SCHEMA, type ApplyResult, type Finish } from "@/lib/finishes";

// Reads one uploaded project document with Claude: what it is, which phase it belongs to, its key facts, and any
// project details it settles (parcel, zone, plot area and outline, levels, rooms...). Facts only fill fields that are
// still empty, so a person's entry or an earlier, better source is never overwritten.

const DOC_TYPES = ["deed", "zoning", "survey", "oid", "brief", "concept", "arch", "cad", "struct", "permit", "benayat", "contract", "orders", "inspect", "paid", "snag", "ccapp", "other"] as const;
const PHASE_OF: Record<string, number> = { deed: 0, zoning: 0, survey: 0, oid: 0, brief: 1, concept: 2, arch: 3, cad: 3, struct: 3, permit: 4, benayat: 4, contract: 5, orders: 5, inspect: 6, paid: 6, snag: 7, ccapp: 7 };

export const SYSTEM = `You read documents uploaded to a home or interior design and build project in Bahrain (title deeds, survey certificates, CPR/CR, Benayat building permit applications and permits, architectural and interior drawings, structural drawings, contracts, BOQs, inspection reports, receipts, snag lists, completion papers). Report only what the document shows; leave fields empty when it doesn't state them. Never guess facts.
- doc_type: deed (title deed), zoning (a UPDA parcel zoning search page or zoning certificate for a parcel: give its zoning code with its name as land_class, e.g. "RA, private residential A", and the parcel number), survey (survey/cadastral certificate or site plan), oid (owner ID, CPR or CR), brief, concept (concept or schematic design, mood, 3D views), arch (architectural or interior plans/elevations), cad, struct, permit (building permit), benayat (Benayat application), contract, orders (BOQ, purchase orders), inspect, paid (payments, receipts), snag, ccapp (completion certificate application), other.
- title: a short name for the document as a person would file it, for example "Title deed 2026-TD-17272".
- summary: one sentence on what it establishes.
- facts: up to 8 label/value pairs worth showing on the project (zone, plot area, built-up area, permit number, dates, owner).
- project: the project details the document states. plot_area_m2 is the registered plot area. land_class is the zoning code with its name when given, e.g. "RA, private residential A".
- plot: only when the document prints the plot's boundary dimensions (a deed map or survey drawing). Give the corner points in metres in drawing order, starting at [0,0], x to the east and y to the south as drawn, from the printed side lengths; and for each side from the first point to the next, whether it faces a road, a neighbour or a shared wall, with its label (road number or parcel number). Empty lists when not printed.
- plot_on_plan: only from a ground floor plan or site plan that draws the plot boundary around the building. Give the boundary's corner points in the SAME metres frame as the floors' rooms (from the same top-left outer corner of the building, x right, y down as drawn), in order round the plot, and for each side from one point to the next whether it faces a road, a neighbour or a shared wall. Read the boundary as drawn on that sheet, never from another sheet. Empty lists when the plan doesn't draw the plot.
- levels: finished floor levels in metres when elevations or sections print them (ground first), with storey heights.
- elevations: only from elevation drawings of the building (front, rear, side elevations; not sections or 3D views). One entry per elevation drawn, with its name as drawn; plan_side: which side of the floor plans it shows (top, bottom, left or right as the plans are drawn) only when this document also has the plans or the sheet says so, else unknown; width_m: the building's width on it from its left outer corner to its right outer corner (leave out boundary walls); garage_door and main_entrance: whether the garage door or the main entrance is on it. Then EVERY window, door, glazed door and garage door on it: storey (0 for the ground floor, 1 for the next, the roof's stair room last), kind, x0 and x1 in metres from the building's left outer corner as drawn, and sill and head heights in metres above that storey's finished floor. Take positions from printed dimensions first, then the scale bar or stated scale, then the storey heights.
- floors: only from floor plan drawings that show rooms or labelled spaces (not 3D views, ceiling or power plans). One entry per storey drawn (ground floor, mezzanine, first floor...), with its name as drawn, its finished level in metres (0 for ground when not printed) and its floor-to-ceiling height when a section or note prints it (else 0). For each room or labelled space give a rectangle in metres: x0 to x1 left to right, y0 to y1 top to bottom as drawn, measured from the top-left outer corner of the building or unit, with the same origin on every storey so they stack. Take sizes from printed dimensions first, then the scale bar or stated scale, then door widths (about 0.9 m) and furniture to judge scale. Rooms should meet at shared walls without overlapping; an L-shaped room is two rectangles with the same name. An open void or double-height space seen from an upper storey is type void. A roof plan that shows a stair room, lift room or other roofed room on the roof is a storey too: name it Roof and trace only those roofed rooms (not the open roof, which is left out). Empty list when no floor plan is shown.
  Room checklist, for every floor plan: first read any room schedule, legend or numbered key printed on the sheet (for example a "No. / Space / Function" table) and the labels on the plan. Then list the enclosed rooms first (toilets and WCs, stores, kitchens and pantries, plant or electrical rooms, offices, bedrooms, any room walled all round with a door), checking every one in the schedule and every small walled room with fixtures (WC pan, basin, shower) appears; then the open zones of open-plan areas (seating, display, reception, circulation). Mark enclosed true for a room walled all round, false for a zone in an open space. Small rooms are easy to miss among furniture symbols: look again before answering. Site plans often show outdoor spaces too: give them their own type with enclosed false (pool for a swimming or plunge pool, terrace for decks, patios, BBQ and outdoor dining, garden for lawns and planting, parking for open car parking and driveways; garage only for a walled or roofed garage; an open path is terrace).
  Openings: for each storey, also list EVERY door, window and run of glazing in the outer walls of the building or unit, each as a segment in the same metres frame (x0,y0 to x1,y1 along the wall, its width the opening's width): a door where the plan shows a door leaf or swing in an outer wall, a window where it shows a window (thin parallel lines or a break in the wall's hatching), shopfront for a run of full-height or sliding glazing (onto a garden, terrace or balcony as well as a street), opening for the garage door and any gap with no door. Go round each storey's whole outline wall by wall: most rooms on an outer wall have at least one window, so a storey with only one or two openings has usually been missed. Leave out doors between rooms inside the building.
- surroundings: only for a unit in a larger building (a shop in a row or a mall, a flat on a floor): the neighbouring units, parking, roads, passages and corridors next to it, each with the side it is on. Empty otherwise.
- Pages may carry a note from the designer saying what they are. Trust it: a page marked as a floor plan of a storey is that storey (use that storey name); a page marked ceiling or power plan is not a floor plan, so trace no rooms from it.`;

const str = { type: "string" } as const, num = { type: "number" } as const;
const obj = (p: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(p), properties: p });
export const SCHEMA = obj({
  doc_type: { type: "string", enum: DOC_TYPES }, title: str, summary: str,
  facts: { type: "array", items: obj({ label: str, value: str }) },
  project: obj({ parcel: str, block: str, area_name: str, road: str, plot_area_m2: num, land_class: str, owner: str, building_type: str, floors: num, built_up_area_m2: num, permit_number: str }),
  plot: obj({ points: { type: "array", items: { type: "array", items: num } }, sides: { type: "array", items: obj({ kind: { type: "string", enum: ["road", "neighbour", "shared"] }, label: str }) } }),
  plot_on_plan: obj({ points: { type: "array", items: { type: "array", items: num } }, sides: { type: "array", items: obj({ kind: { type: "string", enum: ["road", "neighbour", "shared"] } }) } }),
  levels: obj({ bases: { type: "array", items: num }, heights: { type: "array", items: num } }),
  elevations: { type: "array", items: obj({ name: str, plan_side: { type: "string", enum: ["top", "bottom", "left", "right", "unknown"] }, width_m: num, garage_door: { type: "boolean" }, main_entrance: { type: "boolean" },
    openings: { type: "array", items: obj({ storey: num, kind: { type: "string", enum: ["window", "door", "glassdoor", "garage", "opening"] }, x0: num, x1: num, sill: num, head: num }) } }) },
  surroundings: { type: "array", items: obj({ name: str, kind: { type: "string", enum: ["unit", "parking", "road", "passage", "corridor", "open", "other"] }, side: { type: "string", enum: ["top", "bottom", "left", "right"] } }) },
  floors: { type: "array", items: obj({ name: str, level_m: num, height_m: num, rooms: { type: "array", items: obj({ name: str, type: { type: "string", enum: ROOM_TYPES }, enclosed: { type: "boolean" }, x0: num, x1: num, y0: num, y1: num }) },
    openings: { type: "array", items: obj({ kind: { type: "string", enum: ["door", "window", "shopfront", "opening"] }, x0: num, y0: num, x1: num, y1: num }) } }) },
});
type FloorRead = { name: string; level_m: number; height_m: number; rooms: { name: string; type: string; enclosed?: boolean; x0: number; x1: number; y0: number; y1: number }[]; openings?: { kind: OpeningKind; x0: number; y0: number; x1: number; y1: number }[] };
type Read = {
  doc_type: string; title: string; summary: string; facts: { label: string; value: string }[];
  project: { parcel: string; block: string; area_name: string; road: string; plot_area_m2: number; land_class: string; owner: string; building_type: string; floors: number; built_up_area_m2: number; permit_number: string };
  plot: { points: number[][]; sides: { kind: "road" | "neighbour" | "shared"; label: string }[] };
  plot_on_plan?: { points: number[][]; sides: { kind: "road" | "neighbour" | "shared" }[] };
  levels: { bases: number[]; heights: number[] };
  elevations?: ElevationRead[];
  floors: FloorRead[];
  surroundings?: { name: string; kind: string; side: "top" | "bottom" | "left" | "right" }[];
  finishes?: Finish[];
};
// Page pictures made in the browser (see docPages.ts): the chosen pages of this part, as JPEGs.
export type PagesIn = { total: number; parts: number[][]; images: { page: number; data: string; media: "image/jpeg"; tag?: string; text?: string }[] } | null;

// what a designer's page tag tells Claude
const TAG_NOTE: Record<string, string> = {
  read: "", site: "a site plan or survey", section: "a section", elevation: "an elevation", ceiling: "a ceiling or power plan, not a floor plan",
  schedule: "a schedule or list", legal: "a deed, permit or ID document", finishes: "a finishes, materials or concept board for a room",
};
const tagNote = (t?: string) => (!t ? "" : t.startsWith("plan:") ? `the floor plan of the ${t.slice(5)}` : TAG_NOTE[t] ?? "");

// Server fallback when no pictures were sent: the same page choice, sent as trimmed PDFs.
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

export async function planParts(bytes: Buffer): Promise<{ total: number; parts: number[][] }> {
  const total = (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
  const small = bytes.length <= 3 * 1048576;
  return { total, parts: choosePages(small && total <= 4 ? null : await pageTexts(bytes), total, small) };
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
const r2 = (n: number) => Math.round(n * 100) / 100;

// Storeys read from the drawings become the finishes plan and the building's massing. Keys follow the prototype
// (G ground, M mezzanine, F first...).
export function buildPlan(floors: FloorRead[]) {
  const keys: string[] = [];
  // storeys lined up by their stair, then every wall snapped to shared lines so rooms meet and storeys stack exactly
  const usable = snapStoreys(alignStoreys(floors
    .map((f) => ({ ...f, rooms: f.rooms.filter((r) => r.type !== "void" && [r.x0, r.x1, r.y0, r.y1].every(Number.isFinite) && Math.abs(r.x1 - r.x0) > 0.3 && Math.abs(r.y1 - r.y0) > 0.3) }))
    .filter((f) => f.rooms.length)
    .sort((a, b) => a.level_m - b.level_m)).floors).filter((f) => f.rooms.length);
  if (!usable.length) return null;
  const used = new Set<string>();
  const keyOf = (name: string, i: number) => {
    const n = name.toLowerCase();
    let k = /mezz/.test(n) ? "M" : /ground|^gf|basement/.test(n) ? "G" : /first|1st/.test(n) ? "F" : /second|2nd/.test(n) ? "S" : /roof|top/.test(n) ? "R" : `L${i}`;
    while (used.has(k)) k += i;
    used.add(k);
    return k;
  };
  const heights = usable.map((f) => (f.height_m > 1.8 ? f.height_m : /mezz/i.test(f.name) ? 2.6 : 3.2));
  // when every storey says level 0, stack them on the storey heights
  const flat = usable.length > 1 && usable.every((f) => !f.level_m);
  const bases = usable.reduce<number[]>((b, f, i) => [...b, flat ? (i ? b[i - 1] + heights[i - 1] + 0.3 : 0) : f.level_m], []);
  const plan: Record<string, { name: string; level: string; rooms: { r: number[]; id: string; name: string; type: string; group: string; enclosed: boolean }[] }> = {};
  usable.forEach((f, i) => {
    const ids = new Set<string>();
    const key = keyOf(f.name, i); keys.push(key);
    plan[key] = {
      name: f.name, level: `${bases[i] >= 0 ? "+" : ""}${bases[i].toFixed(2)}`,
      rooms: f.rooms.map((r) => {
        const base = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16) || "room";
        let id = base, k = 2;
        while (ids.has(id)) id = `${base}${k++}`;
        ids.add(id);
        return { r: [r2(Math.min(r.x0, r.x1)), r2(Math.max(r.x0, r.x1)), r2(Math.min(r.y0, r.y1)), r2(Math.max(r.y0, r.y1))], id, name: r.name, type: r.type === "other" ? (r.enclosed ? "living" : "terrace") : r.type, group: r.name, enclosed: !!r.enclosed };
      }),
    };
  });
  const all = Object.values(plan).flatMap((f) => f.rooms.map((r) => r.r));
  const box = [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1])), Math.min(...all.map((r) => r[2])), Math.max(...all.map((r) => r[3]))];
  const openings: Opening[] = usable.flatMap((f, i) => (f.openings ?? []).flatMap((o) => {
    const w = [o.x0, o.y0, o.x1, o.y1].every(Number.isFinite) ? onWall(box as [number, number, number, number], o.x0, o.y0, o.x1, o.y1) : null;
    return w ? [{ id: newId(), kind: o.kind, floor: keys[i], at: r2(w.at), width: r2(w.width), wall: w.wall }] : [];
  }));
  return {
    plan, openings,
    landscape: massing(Object.values(plan)).landscape,
    // the outside of the building: clean blocks per storey, windows and doors on their outer walls, balconies
    ...(() => { const b = buildingFrom(usable, heights); return { floors: b.floors, facade: b.openings, balconies: b.balconies }; })(),
    levels: { bases: bases.map(r2), heights: heights.map(r2), slab: 0.3 },
    box,
  };
}

// merge storeys found across parts: a storey seen again keeps whichever reading found more rooms
function mergeFloors(a: FloorRead[] = [], b: FloorRead[] = []) {
  const out = [...a];
  for (const f of b) {
    const i = out.findIndex((x) => x.name.toLowerCase() === f.name.toLowerCase());
    if (i < 0) out.push(f); else if (f.rooms.length > out[i].rooms.length) out[i] = f;
  }
  return out;
}

export async function readDocument(supabase: SupabaseClient, documentId: string, part = 0, pagesIn: PagesIn = null) {
  const { data: doc } = await supabase.from("documents").select("id, project_id, title, storage_path, need_key, created_at").eq("id", documentId).maybeSingle();
  if (!doc?.storage_path) return { ok: false, error: "No file to read." };
  const name = doc.storage_path.split("/").pop() ?? "";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const media = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ["jpg", "jpeg"].includes(ext) ? "image/jpeg" : ext === "webp" ? "image/webp" : null;
  if (!media && !pagesIn?.images?.length) {
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: "CAD files are kept for the drawings layer but can't be read as text yet." }).eq("id", doc.id);
    return { ok: false, error: "Not a PDF or image." };
  }
  // the plan's rooms and the marketplace, so finishes in a design pack can be placed on the finishes plan
  const [{ data: planRow }, { data: market }] = await Promise.all([
    supabase.from("projects").select("plan, unit, scope").eq("id", doc.project_id).single(),
    marketShortlist(supabase, doc.project_id).then((data) => ({ data })),
  ]);
  const roomsNote = finishesContext((planRow?.plan ?? {}) as Parameters<typeof finishesContext>[0], (market ?? []) as Parameters<typeof finishesContext>[1]);
  const client = new Anthropic();
  let sent: Anthropic.Beta.BetaContentBlockParam[] = [];
  const call = async (content: Anthropic.Beta.BetaContentBlockParam[], system: string, schema: Record<string, unknown>, text: string) => {
    const msg = await client.beta.messages.stream({
      model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      system, messages: [{ role: "user", content: [...content, { type: "text", text }] }],
    }).finalMessage();
    if (msg.stop_reason !== "end_turn") throw new Error(`Claude stopped early (${msg.stop_reason}).`);
    return JSON.parse(msg.content.flatMap((x) => (x.type === "text" ? [x.text] : [])).join(""));
  };
  const ask = async (content: Anthropic.Beta.BetaContentBlockParam[]): Promise<Read> => {
    sent = content;
    // a unit in a larger building: trace that unit alone, and say what lies around it
    const unit = (planRow as { unit?: string | null } | null)?.unit;
    const unitNote = unit ? ` This project is unit ${unit} only. Where a plan shows several units, trace unit ${unit} alone under floors (its outline as one room unless the plan divides it), with x0 and y0 at its own top-left corner and its true size from the printed dimensions and area. Leave the other units, parking, driveways and passages out of floors and list each under surroundings with the side of unit ${unit} it lies on (top, bottom, left or right as drawn). Put its shopfront or entrance on the side facing the parking, road or corridor customers come from. If the sheet is printed upside down or mirrored, read it the right way round.` : "";
    return call(content, SYSTEM, SCHEMA, `File name: ${name}. Read this project document.${unitNote}`);
  };
  const pdf = (buf: Buffer): Anthropic.Beta.BetaContentBlockParam => ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
  const pics = (list: NonNullable<PagesIn>["images"], total: number): Anthropic.Beta.BetaContentBlockParam[] =>
    list.flatMap((p) => [{ type: "text" as const, text: `Page ${p.page + 1} of ${total}${tagNote(p.tag) ? ` (the designer marked it as ${tagNote(p.tag)})` : ""}:${p.text ? `
Text printed on the page: ${p.text.slice(0, 2000)}` : ""}` }, { type: "image" as const, source: { type: "base64" as const, media_type: p.media, data: p.data } }]);

  let read: Read, parts = 1, note = "";
  try {
    if (pagesIn?.images?.length) {
      // pictures from the browser: already small, one part at a time
      parts = pagesIn.parts.length;
      const imgs = pagesIn.images;
      try {
        read = await ask(pics(imgs, pagesIn.total));
      } catch (e) {
        if (!tooBig(e) || imgs.length === 1) throw e;
        read = await ask(pics([imgs[0]], pagesIn.total));
        note = `Page ${imgs[1].page + 1} was too large to read and was skipped.`;
      }
      const all = pagesIn.parts.flat();
      if (all.length < pagesIn.total) note = [`Read pages ${all.map((p) => p + 1).join(", ")} of ${pagesIn.total}, chosen for plot, zoning, levels, permit and floor plan details.`, note].filter(Boolean).join(" ");
    } else {
      const { data: blob, error: de } = await supabase.storage.from("documents").download(doc.storage_path);
      if (de || !blob) return { ok: false, error: de?.message ?? "Couldn't fetch the file." };
      const bytes = Buffer.from(await blob.arrayBuffer());
      if (media !== "application/pdf") {
        read = await ask([{ type: "image", source: { type: "base64", media_type: media as "image/png" | "image/jpeg" | "image/webp", data: bytes.toString("base64") } }]);
      } else {
        const plan = await planParts(bytes);
        parts = plan.parts.length;
        const pages = plan.parts[Math.min(part, parts - 1)];
        const whole = parts === 1 && pages.length === plan.total;
        try {
          read = await ask([pdf(whole ? bytes : await extractPages(bytes, pages))]);
        } catch (e) {
          if (!tooBig(e) || pages.length === 1) throw e;
          read = await ask([pdf(await extractPages(bytes, [pages[0]]))]);
          note = `Page ${pages[1] + 1} was too large to read and was skipped.`;
        }
        if (!whole) note = [`Read pages ${plan.parts.flat().map((p) => p + 1).join(", ")} of ${plan.total}, chosen for plot, zoning, levels, permit and floor plan details.`, note].filter(Boolean).join(" ");
      }
    }
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const error = tooBig(e) ? "Even a single page of this document is over the AI gateway's size limit for this account. Use your own Anthropic key in Netlify to lift it." : raw;
    await supabase.from("documents").update({ read_at: new Date().toISOString(), read_error: error }).eq("id", doc.id);
    return { ok: false, error };
  }
  const last = part >= parts - 1;

  // a design pack, concept board or drawing set: a second, focused reading of the same pages for room finishes
  const kind = part === 0 ? read.doc_type : null;
  const earlier = part > 0 ? (((await supabase.from("documents").select("extracted").eq("id", doc.id).single()).data?.extracted ?? {}) as { finishes?: Finish[] }).finishes : [];
  if (roomsNote && sent.length && (kind ? FINISH_DOCS.has(kind) : true)) {
    try {
      read.finishes = (await call(sent, FINISHES_SYSTEM, FINISHES_SCHEMA, `${roomsNote}${earlierNote(earlier)}

File name: ${name}. List the room finishes on these pages.`)).finishes ?? [];
    } catch (e) {
      note = [note, `Finishes weren't read: ${e instanceof Error ? e.message : String(e)}`].filter(Boolean).join(" ");
    }
  }

  // the document row: what it is, its phase, its facts (later parts add facts and fill gaps)
  const { data: prev } = await supabase.from("documents").select("extracted, facts").eq("id", doc.id).single();
  const first = part === 0 || !prev?.extracted;
  const prior = (prev?.extracted ?? null) as Read | null;
  const type = first ? (read.doc_type === "other" ? doc.need_key : read.doc_type) : (prior?.doc_type === "other" ? doc.need_key : prior?.doc_type ?? doc.need_key);
  const facts = [...((first ? [] : prev?.facts ?? []) as string[][]), ...read.facts.map((x) => [x.label, x.value])]
    .filter((x, i, all) => all.findIndex((y) => y[0].toLowerCase() === x[0].toLowerCase()) === i).slice(0, 12);
  const floorsRead = first ? read.floors ?? [] : mergeFloors(prior?.floors, read.floors);
  const finishesRead = first ? read.finishes ?? [] : mergeFinishes(prior?.finishes, read.finishes);
  await supabase.from("documents").update({
    ...(first ? { title: read.title || doc.title, ref: read.summary || name, need_key: type, phase: type && PHASE_OF[type] != null ? PHASE_OF[type] : undefined } : {}),
    facts: facts.length ? facts : null, status: "have", src: "upload",
    extracted: first ? read : { ...prior, ...read, title: prior?.title || read.title, doc_type: prior?.doc_type ?? read.doc_type, floors: floorsRead, finishes: finishesRead, elevations: [...(prior?.elevations ?? []), ...(read.elevations ?? [])] },
    read_at: last ? new Date().toISOString() : null, read_error: note || null,
  }).eq("id", doc.id);

  // the project: fill only what is still empty, and redraw the plot, storeys and levels the documents settle
  const { project, patch } = await applyRead(supabase, doc.project_id, doc.id, first ? read : { ...read, elevations: [...(prior?.elevations ?? []), ...(read.elevations ?? [])] }, floorsRead, type, read.title || prior?.title || name);
  if (!project) return { ok: true, title: read.title, type, filled: [] as string[], part, parts, done: last };

  // finishes in a design pack go straight onto the finishes plan (a person's later choice is kept)
  let finishes: ApplyResult | null = null;
  if (finishesRead.length) {
    finishes = await applyFinishes(supabase, project.id, { id: doc.id, title: read.title || prior?.title || doc.title, created_at: doc.created_at }, finishesRead, ((patch.plan ?? project.plan ?? {}) as Parameters<typeof applyFinishes>[4]));
  }
  const filled = Object.keys(patch).map((k) => (k === "plan" ? "rooms" : k));
  if (finishes?.applied.length) filled.push(`${finishes.applied.length} finish${finishes.applied.length > 1 ? "es" : ""} on the finishes plan`);

  return { ok: true, title: first ? read.title : prior?.title || read.title, type, filled, part, parts, done: last, finishes };
}

type Site = { plot?: number[][]; edges?: unknown[]; floors?: unknown[]; levels?: { bases: number[]; heights: number[]; slab: number }; planFrom?: string; facadeFrom?: string; facadePlan?: FacadeOpening[]; elevations?: Record<string, ElevationRead[]>;
  survey?: { points: number[][]; sides: { kind: string; label?: string }[]; from: string }; planPlot?: { points: number[][]; sides: { kind: string }[]; from: string }; [k: string]: unknown };
type PlanRooms = Record<string, { level?: string; rooms: { r: number[]; type: string }[] }>;

/** Where the plot outline comes from, best first: the boundary drawn on the ground floor plan (already in the plan's
 *  frame); a surveyed outline (cadastral plan, title deed) fitted around the ground floor; the survey as printed when
 *  there are no floor plans yet; else a rectangle around the rooms, marked estimated. */
export function placePlot(site: Site, plan: PlanRooms): { plot: number[][]; edges: unknown[]; status: string; note: string } | null {
  const storeys = Object.values(plan ?? {}).sort((a, b) => parseFloat(a.level ?? "0") - parseFloat(b.level ?? "0"));
  const ground = (storeys[0]?.rooms ?? []).filter((x) => x.r?.length === 4 && x.type !== "pool" && x.type !== "garden" && x.type !== "terrace" && x.type !== "parking");
  const survey = site.survey?.points?.length && site.survey.points.length >= 3 ? site.survey : null;
  const drawn = site.planPlot?.points?.length && site.planPlot.points.length >= 3 && site.planPlot.from === site.planFrom ? site.planPlot : null;
  const surveySides = (n: number) => (survey && survey.sides.length === n ? survey.sides : null);
  if (drawn) {
    const labels = surveySides(drawn.points.length);
    return { plot: drawn.points.map((p) => p.map(r2)), edges: drawn.points.map((_, i) => ({ kind: drawn.sides[i]?.kind ?? labels?.[i]?.kind ?? "neighbour" })), status: "traced", note: "Plot boundary traced from the ground floor plan, in the same frame as the rooms. Check it before the client sees it." };
  }
  if (survey && ground.length) {
    const fit = fitPlot(survey.points, ground.map((x) => ({ r: x.r as [number, number, number, number], type: x.type })), survey.sides);
    if (fit) return {
      plot: fit.points, edges: survey.points.map((_, i) => ({ kind: survey.sides[i]?.kind ?? "neighbour", label: survey.sides[i]?.label || undefined })), status: fit.ambiguous ? "estimated" : "traced",
      note: fit.ambiguous
        ? "Surveyed outline placed around the ground floor, but it fits about as well mirrored, so which way round it goes is a guess. Read the ground floor drawing again (it usually draws the plot line) to settle it, and check before the client sees it."
        : `Surveyed outline fitted around the ground floor${fit.mirrored ? " (the survey was read the other way up, so it was mirrored)" : ""}, with the garage and entrance on a road. Check which side faces the road before the client sees it.`,
    };
  }
  if (survey && !ground.length) return { plot: survey.points.map((p) => p.map(r2)), edges: survey.points.map((_, i) => ({ kind: survey.sides[i]?.kind ?? "neighbour", label: survey.sides[i]?.label || undefined })), status: "traced", note: "Traced from the document's printed dimensions. Check it before the client sees it." };
  if (ground.length) {
    const all = storeys.flatMap((s) => s.rooms.map((x) => x.r));
    const x0 = Math.min(...all.map((q) => q[0])), x1 = Math.max(...all.map((q) => q[1])), y0 = Math.min(...all.map((q) => q[2])), y1 = Math.max(...all.map((q) => q[3]));
    const plot = [[x0 - 1, y0 - 1], [x1 + 1, y0 - 1], [x1 + 1, y1 + 1], [x0 - 1, y1 + 1]].map((p) => p.map(r2));
    return { plot, edges: plot.map(() => ({ kind: "shared" })), status: "estimated", note: "Outline taken from the rooms on the floor plans; no survey yet." };
  }
  return null;
}

/** Applies one document's reading to its project: empty fields filled, the survey and the floor plans kept on the
 *  site, the plot redrawn from the best source so far, storeys and levels updated. `rebuild` lets a document that
 *  isn't the plan's current source set the rooms (used when the model is rebuilt from every document). */
export async function applyRead(supabase: SupabaseClient, projectId: string, docId: string, read: Read, floorsRead: FloorRead[], type: string | null, src: string, opts: { rebuild?: boolean } = {}) {
  const { data: project } = await supabase.from("projects").select("id, parcel, block, area, place, land_class, plot_area, site, plan, model_mode").eq("id", projectId).single();
  const patch: Record<string, unknown> = {};
  if (!project) return { project: null, patch };
  const r = read.project;
  if (r.parcel && empty(project.parcel)) patch.parcel = r.parcel;
  if (r.block && empty(project.block)) patch.block = r.block;
  if (r.area_name && empty(project.area)) patch.area = r.area_name;
  if ((r.area_name || r.block) && empty(project.place)) patch.place = [r.area_name, r.block && `block ${r.block}`, r.road && `road ${r.road}`].filter(Boolean).join(", ");
  // the zoning class from an official document (title deed, survey, permit) replaces whatever was typed in before
  const official = ["deed", "zoning", "survey", "benayat", "permit"].includes(type ?? "");
  if (r.land_class && (official || empty(project.land_class))) patch.land_class = r.land_class;
  if (r.plot_area_m2 > 0 && empty(project.plot_area)) patch.plot_area = r.plot_area_m2;

  const before = (project.site ?? {}) as Site;
  let site: Site = before, plan = (project.plan ?? {}) as PlanRooms, changed = false;
  const layers: { layer: string; status: string; source: string; note: string | null }[] = [];

  // a surveyed outline is kept as printed; where it goes is decided below, with the rooms
  const pts = (read.plot?.points ?? []).filter((p) => p.length === 2 && p.every(Number.isFinite));
  if (pts.length >= 3) { site = { ...site, survey: { points: pts, sides: read.plot.sides ?? [], from: docId } }; changed = true; }

  // rooms from the floor plans: the finishes plan and the 3D model, unless a person or another drawing set made one
  const hasPlan = Object.keys(plan).length > 0;
  // a zoning layout from the discovery meeting is only a starting point: the designer's first drawn plan replaces it
  const built = (opts.rebuild || !hasPlan || site.planFrom === docId || site.planFrom === "zoning") ? buildPlan(floorsRead) : null;
  if (built) {
    const drawn = (read.plot_on_plan?.points ?? []).filter((p) => p.length === 2 && p.every(Number.isFinite));
    site = {
      openings: [], balconies: [], boundaryH: 0.6, ...site,
      // windows, doors and balconies come with the drawings, unless a person set the facade by hand
      ...(site.facadeFrom === "hand" ? {} : { facadePlan: built.facade, balconies: built.balconies }),
      floors: built.floors, landscape: { ...((site.landscape ?? {}) as object), pool: undefined, paving: undefined, ...built.landscape },
      // levels from a section or elevation when they cover every storey; else the plans' own
      levels: read.levels.bases.length >= built.floors.length ? storeyLevels(read.levels.bases, read.levels.heights, built.floors.length) : site.levels && site.levels.bases.length >= built.floors.length ? storeyLevels(site.levels.bases, site.levels.heights, built.floors.length) : built.levels,
      planFrom: docId,
      planPlot: drawn.length >= 3 ? { points: drawn, sides: read.plot_on_plan?.sides ?? [], from: docId } : undefined,
    };
    const prevInterior = (before as { interior?: InteriorSetup }).interior;
    if (built.openings.length && prevInterior?.source !== "hand") site = { ...site, interior: { openings: built.openings, source: "traced" } };
    if (read.surroundings?.length) site = { ...site, surroundings: read.surroundings.slice(0, 16) };
    plan = built.plan as PlanRooms;
    patch.plan = built.plan;
    patch.model_mode = "Full model";
    changed = true;
    layers.push({ layer: "rooms", status: "traced", source: src, note: "Rooms traced by Claude from the floor plans. Check sizes against the drawings." });
    layers.push({ layer: "floors", status: "traced", source: src, note: `${built.floors.length} storey${built.floors.length > 1 ? "s" : ""} from the floor plans.` });
  } else if (read.levels.bases.length && site.floors?.length) {
    const n = site.floors.length;
    site = { ...site, levels: read.levels.bases.length >= n ? storeyLevels(read.levels.bases, read.levels.heights, n) : { bases: read.levels.bases, heights: read.levels.heights.length ? read.levels.heights : site.levels?.heights ?? [], slab: 0.3 } };
    changed = true;
    layers.push({ layer: "levels", status: "traced", source: src, note: site.levels ? `Floors at ${site.levels.bases.map((b) => `+${b.toFixed(2)}`).join(", ")}; clear heights ${site.levels.heights.join(", ")} m.` : null });
  }

  // elevations give each side its windows and doors with their real heights; the facade is put together from every
  // elevation read so far, with the plans' openings on the sides no elevation shows
  if (read.elevations?.length) { site = { ...site, elevations: { ...(site.elevations ?? {}), [docId]: read.elevations } }; changed = true; }
  const facade = () => {
    if (site.facadeFrom === "hand" || !site.floors?.length) return;
    const elevs = Object.values(site.elevations ?? {}).flat();
    const { openings, fromElevations } = composeFacade(site.floors as Block[][], site.facadePlan ?? [], elevs, site.levels?.heights ?? []);
    site = { ...site, openings };
    const all = ["top", "bottom", "left", "right"];
    const missing = all.filter((s) => !fromElevations.includes(s as never));
    layers.push({
      layer: "openings", status: openings.length ? "traced" : "missing", source: src,
      note: fromElevations.length
        ? `${openings.length} windows and doors; ${fromElevations.join(", ")} from the elevations${missing.length ? `, ${missing.join(", ")} from the plans only (no elevation read for ${missing.length > 1 ? "those sides" : "that side"})` : ""}.`
        : openings.length ? `${openings.length} windows and doors from the floor plans; no elevation read yet, so sills and heads are typical ones.` : "No windows read yet: upload the elevations.",
    });
  };

  // the plot follows the best source so far, unless a person confirmed it
  if (changed) {
    const { data: plotLayer } = await supabase.from("project_layers").select("status").eq("project_id", projectId).eq("layer", "plot").maybeSingle();
    const mayRedraw = opts.rebuild || !plotLayer || plotLayer.status === "estimated" || plotLayer.status === "traced";
    const placed = mayRedraw ? placePlot(site, plan) : null;
    if (placed) {
      site = { boundaryH: 2.1, openings: [], balconies: [], landscape: {}, ...site, plot: placed.plot, edges: placed.edges, levels: site.levels ?? { bases: [0.45], heights: [3.2], slab: 0.3 }, floors: site.floors ?? [] };
      if (placed.status !== "estimated" && (site.boundaryH as number) < 1) site = { ...site, boundaryH: 2.1 };
      // with the plot settled, the garage door faces a road
      if (placed.status !== "estimated" && site.floors?.length) site = { ...site, floors: garageToRoad(site.floors as Block[][], placed.plot, placed.edges as { kind?: string }[]) };
      if (!site.floors?.length && project.model_mode !== "Full model") patch.model_mode = "Land only";
      layers.push({ layer: "plot", status: placed.status, source: src, note: placed.note });
    }
    facade();
    patch.site = site;
  }
  if (r.land_class) layers.push({ layer: "zone", status: official ? "confirmed" : "traced", source: src, note: r.land_class });
  if (Object.keys(patch).length) await supabase.from("projects").update(patch).eq("id", project.id);
  for (const l of layers) await supabase.from("project_layers").upsert({ project_id: project.id, ...l, updated_at: new Date().toISOString() }, { onConflict: "project_id,layer" });
  return { project, patch };
}
