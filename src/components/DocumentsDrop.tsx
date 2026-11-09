"use client";

import { checkWithRegistry } from "@/lib/deedQr";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MAX_UPLOAD_MB } from "@/lib/uploads";
import { partsFromTags, planPdf, shrinkImage, type PageTags, type PageTurns, type PdfPlan } from "@/lib/docPages";
import PagePicker from "@/components/PagePicker";

type Item = { name: string; state: "uploading" | "reading" | "done" | "error"; note: string };
// asks the designer which pages of a long PDF to read and what each is; null lets Claude choose
export type ChoosePages = (name: string, plan: PdfPlan) => Promise<{ tags: PageTags; turns: PageTurns } | null>;

// Drop any project document; it's stored privately, then Claude reads it, files it under its phase and fills
// the project's empty details (parcel, zone, plot area and outline) from it.
export async function uploadAndRead(projectId: string, phase: number, file: File, onState: (s: Item["state"], note: string) => void, choose?: ChoosePages) {
  const supabase = createClient();
  onState("uploading", "Uploading…");
  const path = `${projectId}/inbox/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
  const { error: ue } = await supabase.storage.from("documents").upload(path, file);
  if (ue) { onState("error", `Didn't upload: ${ue.message}`); return; }
  const { data: doc, error: ie } = await supabase.from("documents").insert({ project_id: projectId, phase, title: file.name.replace(/\.[^.]+$/, ""), ref: file.name, status: "have", src: "upload", storage_path: path }).select("id").single();
  if (ie || !doc) { onState("error", `Uploaded, but couldn't be listed: ${ie?.message}`); return; }
  await readUploaded(doc.id, onState, file, choose);
}

// The browser picks the pages worth reading and sends them as small pictures, a part at a time, so no request is
// over the AI gateway's size limit. Files it can't picture (CAD) go to the server as they are.
// always: reading a document again opens the page chooser even for a short one, so a sheet can be turned the right way up
async function preparePages(documentId: string, file?: File, choose?: ChoosePages, onState?: (s: Item["state"], note: string) => void, always = false) {
  if (!file) {
    const supabase = createClient();
    const { data: row } = await supabase.from("documents").select("storage_path").eq("id", documentId).maybeSingle();
    if (!row?.storage_path) return null;
    const { data: blob } = await supabase.storage.from("documents").download(row.storage_path);
    if (!blob) return null;
    file = new File([blob], row.storage_path.split("/").pop() ?? "document", { type: blob.type });
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  try {
    if (ext === "pdf") {
      const plan = await planPdf(file);
      if (!choose || (plan.total <= 4 && !always)) return { total: plan.total, parts: plan.parts, pictures: (pages: number[]) => plan.pictures(pages) };
      onState?.("reading", "Choose the pages to read…");
      const picked = await choose(file.name, plan);
      const tags = picked?.tags;
      if (!tags) return { total: plan.total, parts: plan.parts, pictures: (pages: number[]) => plan.pictures(pages) };
      return { total: plan.total, parts: partsFromTags(tags), pictures: (pages: number[]) => plan.pictures(pages, tags, picked?.turns) };
    }
    if (["png", "jpg", "jpeg", "webp", "heic"].includes(ext)) {
      const pic = await shrinkImage(file);
      return { total: 1, parts: [[0]], pictures: async () => [pic] };
    }
  } catch { /* unreadable in the browser: let the server try */ }
  return null;
}

export async function readUploaded(documentId: string, onState: (s: Item["state"], note: string) => void, file?: File, choose?: ChoosePages, always = false) {
  // large documents come back in parts; read each in turn, merging as they arrive
  onState("reading", "Choosing the pages to read…");
  const prep = await preparePages(documentId, file, choose, onState, always);
  const filled = new Set<string>();
  let title = "", type = "";
  for (let part = 0; part < 20; part++) {
    onState("reading", part ? `Claude is reading part ${part + 1}${prep ? ` of ${prep.parts.length}` : ""}…` : "Claude is reading it…");
    const body = prep && part < prep.parts.length
      ? JSON.stringify({ total: prep.total, parts: prep.parts, images: await prep.pictures(prep.parts[part]) })
      : undefined;
    const r = await fetch(`/api/documents/${documentId}/read?part=${part}`, { method: "POST", body, headers: body ? { "content-type": "application/json" } : undefined });
    const j = await r.json().catch(() => ({ ok: false, error: r.status === 504 || r.status === 502 ? "The read took longer than the server allows. Try again; large documents are read in parts." : `Server error ${r.status}` }));
    if (!j.ok) { onState("error", `${title ? `Read in part (filed as ${title}). ` : "Saved, but not read: "}${j.error}`); return; }
    title = j.title || title;
    type = j.type || type;
    // each part reports the finishes placed so far, so only the latest count is kept
    (j.filled ?? []).forEach((f: string) => { if (/finishes plan$/.test(f)) [...filled].filter((x) => /finishes plan$/.test(x)).forEach((x) => filled.delete(x)); filled.add(f.replace("_", " ")); });
    if (j.done) break;
    onState("reading", `Read part ${part + 1} of ${j.parts}…`);
  }
  const filedAs = `Filed as ${title}${filled.size ? `; filled ${[...filled].join(", ")}` : ""}`;
  // a title deed is checked against the land registry through the QR code printed on it
  if (type === "deed") {
    onState("reading", `${filedAs}. Checking it with the land registry…`);
    const c = await checkWithRegistry(documentId, file).catch(() => ({ ok: false, error: "The land registry check didn't finish.", summary: undefined }));
    onState("done", `${filedAs}. ${c.ok ? c.summary : c.error}`);
    return;
  }
  onState("done", filedAs);
}

export default function DocumentsDrop({ projectId, phase, unread = [], readable = [] }: { projectId: string; phase: number; unread?: string[]; readable?: { id: string; title: string }[] }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [picker, setPicker] = useState<{ name: string; plan: PdfPlan } | null>(null);
  const answer = useRef<((t: { tags: PageTags; turns: PageTurns } | null) => void) | null>(null);
  const choose: ChoosePages = (name, plan) => new Promise((done) => { answer.current = done; setPicker({ name, plan }); });

  async function add(list: FileList | null) {
    if (!list?.length) return;
    const files = [...list];
    const start = items.length;
    setItems((it) => [...it, ...files.map((f) => ({ name: f.name, state: "uploading" as const, note: f.size > MAX_UPLOAD_MB * 1048576 ? `Over the ${MAX_UPLOAD_MB} MB limit per file` : "Waiting…" }))]);
    for (const [i, f] of files.entries()) {
      const set = (state: Item["state"], note: string) => setItems((it) => it.map((x, k) => (k === start + i ? { ...x, state, note } : x)));
      if (f.size > MAX_UPLOAD_MB * 1048576) { set("error", `Over the ${MAX_UPLOAD_MB} MB limit per file. Split or compress it.`); continue; }
      await uploadAndRead(projectId, phase, f, set, choose);
    }
    router.refresh();
  }

  const [again, setAgain] = useState("");
  async function readAgain() {
    const doc = readable.find((d) => d.id === again);
    if (!doc) return;
    const i = items.length;
    setItems((it) => [...it, { name: doc.title, state: "reading", note: "Waiting…" }]);
    await readUploaded(doc.id, (state, note) => setItems((it) => it.map((x, k) => (k === i ? { ...x, state, note } : x))), undefined, choose, true);
    router.refresh();
  }

  // the plot, storeys and levels drawn again from every document already read, in the order that makes sense
  const [rebuilding, setRebuilding] = useState("");
  async function rebuild() {
    if (!window.confirm("Rebuild the plot, storeys and levels from the documents already read? Traced rooms and the plot outline are redrawn; rooms you checked on the room list, zoning, windows set by hand and landscaping are kept. Nothing is read again.")) return;
    setRebuilding("Rebuilding the model from the documents…");
    const r = await fetch(`/api/projects/${projectId}/rebuild`, { method: "POST" });
    const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
    if (!r.ok || !j.ok) { setRebuilding(j.error ?? "The rebuild didn't finish."); return; }
    setRebuilding(`Rebuilt from ${j.used.length} document${j.used.length === 1 ? "" : "s"}${j.planFrom ? `; rooms from ${j.planFrom}` : ""}. ${j.kept ?? ""} Reloading the 3D…`);
    window.location.reload();
  }

  async function readPending() {
    const start = items.length;
    setItems((it) => [...it, ...unread.map((_, i) => ({ name: `Document ${i + 1} of ${unread.length}`, state: "reading" as const, note: "Waiting…" }))]);
    for (const [i, id] of unread.entries()) await readUploaded(id, (state, note) => setItems((it) => it.map((x, k) => (k === start + i ? { ...x, state, note } : x))), undefined, choose);
    router.refresh();
  }

  return (
    <div className="ppanel" id="add-documents" style={{ marginTop: 16, scrollMarginTop: 24 }}>
      <h3 style={{ fontSize: 22, marginBottom: 6 }}>Add documents</h3>
      <p style={{ color: "var(--ink-2)", fontSize: 14, marginBottom: 12 }}>Drop deeds, survey certificates, permits, drawings, design packs or reports. Claude reads each one, files it under its phase and fills in the plot, zone and permit details it finds. Finishes in a design pack go straight onto the finishes plan. The 3D sharpens as documents arrive.</p>
      {unread.length > 0 && !items.length && (
        <div className="wnote" style={{ marginBottom: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span>{unread.length} uploaded document{unread.length > 1 ? "s haven't" : " hasn't"} been read fully yet.</span>
          <button type="button" className="btn sm" onClick={readPending}>Read {unread.length > 1 ? "them" : "it"} now</button>
        </div>
      )}
      <label className="drop" style={over ? { borderColor: "var(--blueprint)", background: "var(--blueprint-soft)" } : undefined}
        onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
        <input id="add-documents-input" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.dwg,.dxf,.ifc" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <b>{over ? "Drop to add" : "Drop documents here, or click to choose"}</b><span>PDF or images are read automatically; CAD files are stored for the drawings layer. Up to {MAX_UPLOAD_MB} MB each.</span>
      </label>
      {readable.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 12, fontSize: 13.5 }}>
          <span style={{ color: "var(--ink-2)" }}>Read a document again, choosing its pages:</span>
          <select value={again} onChange={(e) => setAgain(e.target.value)} aria-label="Document to read again" style={{ font: "inherit", padding: "5px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--surface-2)", color: "var(--ink)", maxWidth: 320 }}>
            <option value="">Choose a document</option>
            {readable.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
          <button type="button" className="btn sm ghostb" disabled={!again} onClick={readAgain}>Read again</button>
        </div>
      )}
      {readable.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8, fontSize: 13.5 }}>
          <span style={{ color: "var(--ink-2)" }}>The 3D out of step with the documents?</span>
          <button type="button" className="btn sm ghostb" disabled={!!rebuilding && !/didn't|error|first|No documents/i.test(rebuilding)} onClick={rebuild}>Rebuild the model from the documents</button>
          {rebuilding && <small style={{ color: "var(--ink-2)" }} role="status">{rebuilding}</small>}
        </div>
      )}
      {picker && <PagePicker key={picker.name} name={picker.name} plan={picker.plan} onDone={(t, turns) => { setPicker(null); answer.current?.(t ? { tags: t, turns: turns ?? {} } : null); answer.current = null; }} />}
      {items.length > 0 && (
        <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5 }}>
          {items.map((it, i) => (
            <li key={i} style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
              <span className={`dsrc ${it.state === "done" ? "ok" : it.state === "error" ? "wait" : "ex"}`}>{it.state === "done" ? "Read" : it.state === "error" ? "Check" : it.state === "reading" ? "Reading" : "Uploading"}</span>
              <b style={{ fontWeight: 500 }}>{it.name}</b><small style={{ color: "var(--ink-2)" }}>{it.note}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
