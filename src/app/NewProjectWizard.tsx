"use client";

import { useEffect, useState } from "react";
import { countryOf, GROUP_LABEL, ruleFor, zoneLabel, type ZoneGroup } from "@/lib/zoning";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MAX_UPLOAD_MB } from "@/lib/uploads";
import { readUploaded } from "@/components/DocumentsDrop";
import StudioLink from "@/components/StudioLink";

type Phase = { n: string; d: string };
type Need = { p: number; id: string; t: string; why: string; req?: number; layer?: string };
type DocState = "have" | "later";

const WSTEPS = ["Client and project", "Where it is now", "Documents", "3D readiness", "Review"];
const TYPES = ["Villa", "Townhouse", "Apartment fit-out", "Commercial"];
// the kind of work decides which documents are asked for, what Claude looks for and which 3D views open
const SCOPES = [["build", "New build"], ["renovation", "Renovation"], ["interior", "Interior fit-out"]] as const;
const scopeFor = (type: string) => (/fit-out|commercial/i.test(type) ? "interior" : "build");
// file names are sorted into the document list the same way the prototype did
const RULES: [string, RegExp][] = [["deed", /deed|title/i], ["survey", /survey|cadast/i], ["oid", /\bid\b|cpr|passport|\bcr\b/i], ["brief", /brief|mood/i], ["concept", /concept/i],
  ["cad", /\.(dwg|dxf|ifc)$/i], ["struct", /struct/i], ["arch", /drawing|arch|plan|elevation/i], ["benayat", /benayat|application/i], ["permit", /permit/i],
  ["contract", /contract|agreement/i], ["orders", /boq|order/i], ["inspect", /inspect/i], ["paid", /payment|receipt/i], ["snag", /snag/i], ["ccapp", /completion/i]];
// URL name for a project: readable, with a short random tail so two "Riffa villa" projects never collide
const makeSlug = (name: string) =>
  `${name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project"}-${Math.random().toString(36).slice(2, 6)}`;
const blank = { step: 0, client: "", contact: "", name: "", type: "Villa", scope: "build", maps: "", unit: "", area: "", block: "", plotArea: "", zone: "", phase: 0 };

// The prototype's "New project" dialog, saving to Supabase. Opens from any button marked data-new.
export default function NewProjectWizard({ phases, needs, studioId }: { phases: Phase[]; needs: Need[]; studioId: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(blank);
  const [docs, setDocs] = useState<Record<string, DocState>>({});
  const [files, setFiles] = useState<{ file: File; need: string }[]>([]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-new]")) return;
      e.preventDefault(); setW(blank); setDocs({}); setFiles([]); setErr(""); setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("click", onClick); addEventListener("keydown", onKey);
    return () => { document.removeEventListener("click", onClick); removeEventListener("keydown", onKey); };
  }, []);

  const needed = needs.filter((n) => n.p < w.phase || (n.p === w.phase && n.p >= 5));
  const state = (id: string) => docs[id] ?? "missing";
  const has = (id: string) => state(id) === "have";
  const plot = has("survey"), floors = has("arch") || has("cad"), cad = has("cad");
  const interior = w.scope === "interior";
  const layers: [string, string, boolean][] = interior ? [
    ["Unit outline and rooms", floors ? (cad ? "Exact from CAD" : "Traced from the floor plans, then you check them in the room list") : "Waiting for the interior floor plans", floors],
    ["Doors, windows and shopfront", floors ? "Read from the floor plans; you can set them by hand" : "Estimated at the entrance until plans arrive", floors],
    ["Mezzanines and stairs", floors ? "From the plans of each storey" : "Added when a plan shows them", floors],
    ["The block around it", w.maps.trim() ? "From the maps link: roads, neighbours and sun" : "Add the maps link to see it", !!w.maps.trim()]] : [
    ["Plot and boundary", plot ? (cad ? "Exact from CAD" : "Traced, then you confirm") : "Waiting for the survey certificate", plot],
    ["Floors and rooms", floors ? (cad ? "Exact from CAD" : "Traced, then you confirm") : "Waiting for architectural drawings", floors],
    ["Windows and doors", floors ? (cad ? "Exact from CAD" : "Read from the elevations") : "Drawn as solid walls until drawings arrive", floors],
    ["Landscape", "You add it in the design editor", true]];
  const mode = interior ? (floors ? "Full model" : "Estimated space") : plot && floors ? "Full model" : plot ? "Land only" : "Estimated plot";
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setW({ ...w, [k]: e.target.value, ...(k === "type" ? { scope: scopeFor(e.target.value) } : {}) });

  // Every file is kept and shown; its document type is guessed from the name and can be changed.
  function addPack(list: FileList | null) {
    if (!list?.length) return;
    const tooBig = [...list].filter((f) => f.size > MAX_UPLOAD_MB * 1048576);
    setErr(tooBig.length ? `${tooBig.map((f) => `${f.name} (${kb(f.size)})`).join(", ")} ${tooBig.length > 1 ? "are" : "is"} over the ${MAX_UPLOAD_MB} MB limit per file. Split or compress ${tooBig.length > 1 ? "them" : "it"}, or add ${tooBig.length > 1 ? "them" : "it"} later once larger uploads are switched on.` : "");
    const added = [...list].filter((f) => f.size <= MAX_UPLOAD_MB * 1048576).map((file) => ({ file, need: RULES.find(([, re]) => re.test(file.name))?.[0] ?? "other" }));
    const next = [...files, ...added.filter((a) => !files.some((f) => f.file.name === a.file.name && f.file.size === a.file.size))];
    setFiles(next); syncDocs(next);
  }
  function syncDocs(list: { need: string }[]) {
    const d = { ...docs };
    list.forEach((f) => { if (f.need !== "other") d[f.need] = "have"; });
    setDocs(d);
  }
  const fileFor = (id: string) => files.find((f) => f.need === id)?.file;
  const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  async function create() {
    if (!studioId) { setErr("Your account isn't linked to a studio yet."); return; }
    setBusy(true); setErr("");
    const supabase = createClient();
    try {
      let client_id: string | null = null;
      if (w.client) {
        const { data, error } = await supabase.from("clients").insert({ studio_id: studioId, name: w.client, contact: w.contact || null }).select("id").single();
        if (error) throw error; client_id = data.id;
      }
      const slug = makeSlug(w.name);
      const place = [w.area, w.block && `block ${w.block}`].filter(Boolean).join(", ") || null;
      // Saved without reading the row back: the read policy can't see a project inside the
      // statement that creates it, so for designers (not admins) insert-and-return is refused.
      // The slug is unique, so the new id is looked up right after.
      const { error: pe } = await supabase.from("projects").insert({
        studio_id: studioId, slug, name: w.name, client_id, building_type: w.type, scope: w.scope, maps_url: w.maps.trim() || null, unit: w.unit.trim() || null, area: w.area || null, block: w.block || null, place,
        land_class: (!interior && ruleFor(w.zone) ? zoneLabel(ruleFor(w.zone)!) : null) ?? "From the Benayat file", plot_area: Number(w.plotArea) > 0 ? Number(w.plotArea) : null, phase: w.phase, stage_now: 0, model_mode: mode, model_published: false,
      });
      if (pe) throw pe;
      const { data: p, error: ge } = await supabase.from("projects").select("id").eq("studio_id", studioId).eq("slug", slug).single();
      if (ge) throw ge;

      // upload every file first, then record one document row per file and one per still-needed item
      const docRows: Record<string, unknown>[] = [];
      for (const [i, { file, need }] of files.entries()) {
        setBusyText(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
        const storage_path = `${p.id}/${need}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
        const { error } = await supabase.storage.from("documents").upload(storage_path, file, { upsert: true });
        if (error) throw new Error(`${file.name} didn't upload: ${error.message}`);
        const n = needs.find((x) => x.id === need);
        docRows.push({ project_id: p.id, phase: n?.p ?? w.phase, need_key: n ? need : null, title: n?.t ?? file.name.replace(/\.[^.]+$/, ""), ref: file.name, status: "have", src: "upload", storage_path });
      }
      for (const n of needed) {
        if (files.some((f) => f.need === n.id)) continue;
        const s = state(n.id);
        docRows.push({ project_id: p.id, phase: n.p, need_key: n.id, title: n.t, ref: s === "later" ? "Client to send" : n.why, status: s === "have" ? "have" : s === "later" ? "later" : "missing", src: null, storage_path: null });
      }
      let toRead: string[] = [];
      if (docRows.length) {
        const { data: inserted, error } = await supabase.from("documents").insert(docRows).select("id, storage_path");
        if (error) throw error;
        toRead = (inserted ?? []).filter((d) => d.storage_path).map((d) => d.id);
      }

      const missing = needed.filter((n) => n.req && state(n.id) !== "have");
      if (missing.length) await supabase.from("needs").insert(missing.map((n) => ({ project_id: p.id, title: `Upload the ${n.t.toLowerCase()}`, detail: `${w.name}. ${n.why}`, waiting: false })));
      const st = (ok: boolean, exact: boolean) => (ok ? (exact ? "confirmed" : "traced") : "missing");
      await supabase.from("project_layers").insert([
        { project_id: p.id, layer: "plot", status: st(plot, cad), source: plot ? "Survey certificate" : null },
        { project_id: p.id, layer: "floors", status: st(floors, cad), source: floors ? (cad ? "CAD export" : "Floor plans") : null },
        { project_id: p.id, layer: "openings", status: st(floors, cad), source: floors ? (cad ? "CAD export" : "Elevations") : null },
        { project_id: p.id, layer: "rooms", status: st(floors, cad), source: floors ? "Floor plans" : null },
        { project_id: p.id, layer: "zone", status: has("benayat") ? "confirmed" : "missing", source: has("benayat") ? "Benayat application" : null },
        { project_id: p.id, layer: "levels", status: "missing" }, { project_id: p.id, layer: "landscape", status: "missing" },
      ]);

      setOpen(false); setBusy(false);
      setToast(`Created ${w.name}${files.length ? ` with ${files.length} document${files.length > 1 ? "s" : ""} uploaded` : ""}. It opens at phase ${w.phase}, ${(phases[w.phase]?.n ?? "").toLowerCase()}.`);
      setTimeout(() => setToast(""), 4200);
      router.refresh();
      // the maps link becomes the area model and site analysis in the background
      if (w.maps.trim()) (async () => {
        const loc = await fetch("/api/location", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: w.maps.trim() }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (loc) await fetch(`/api/projects/${p.id}/area`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ location: loc }) }).catch(() => null);
      })();
      // Claude reads each uploaded file in the background and fills the project from it
      if (toRead.length) {
        setToast(`Created ${w.name}. Claude is reading ${toRead.length} document${toRead.length > 1 ? "s" : ""} to fill in the plot and permit details…`);
        (async () => { for (const id of toRead) await readUploaded(id, () => {}); setToast("Documents read. The project details and 3D are updated."); router.refresh(); setTimeout(() => setToast(""), 5000); })();
      }
    } catch (e) {
      setBusy(false);
      setErr(`Couldn't create the project: ${(e as { message?: string })?.message ?? e}`);
    }
  }

  function next() {
    if (w.step === 0 && !w.name.trim()) { setErr("Add a project name to continue."); return; }
    setErr("");
    if (w.step < 4) setW({ ...w, step: w.step + 1 }); else create();
  }

  const list = needed, haveN = list.filter((n) => has(n.id)).length, miss = list.filter((n) => n.req && !has(n.id));
  return (
    <>
      {toast && <div className="toast" role="status">{toast}</div>}
      {open && (
        <div className="wiz">
          <div className="wscrim" onClick={() => setOpen(false)}></div>
          <div className="wpanel" role="dialog" aria-modal="true" aria-labelledby="wizT">
            <header className="whead"><h2 id="wizT">New project</h2><button type="button" className="linkb" onClick={() => setOpen(false)}>Cancel</button></header>
            {/* no studio yet: link one first, then the steps appear once the page refreshes with it */}
            {!studioId ? <div className="wbody"><StudioLink /></div> : <>
            <ol className="wsteps">{WSTEPS.map((s, i) => <li key={s} className={i < w.step ? "done" : i === w.step ? "now" : ""}><span>{i + 1}</span>{s}</li>)}</ol>
            <div className="wbody">
              {w.step === 0 && <>
                <h3>Who is the client, and what are we building?</h3>
                <div className="fgrid">
                  <label className="fld"><span>Client name</span><input value={w.client} onChange={set("client")} autoComplete="name" placeholder="e.g. Fatima Al Khalifa" autoFocus /></label>
                  <label className="fld"><span>Phone or email</span><input value={w.contact} onChange={set("contact")} autoComplete="email" /></label>
                  <label className="fld"><span>Project name</span><input value={w.name} onChange={set("name")} placeholder="e.g. Riffa townhouse" /></label>
                  <label className="fld"><span>Building type</span><select value={w.type} onChange={set("type")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
                  <label className="fld"><span>Work</span><select value={w.scope} onChange={set("scope")}>{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                  <label className="fld full"><span>Google Maps link</span><input value={w.maps} onChange={set("maps")} inputMode="url" placeholder="Paste the site's location, for the area view and site analysis" /></label>
                  <label className="fld"><span>Area</span><input value={w.area} onChange={set("area")} placeholder="e.g. Riffa" /></label>
                  <label className="fld"><span>Block</span><input value={w.block} onChange={set("block")} inputMode="numeric" placeholder="e.g. 909" /></label>
                  {interior && <label className="fld"><span>Unit or shop number</span><input value={w.unit} onChange={set("unit")} placeholder="e.g. BF-02, if it sits in a larger building" /></label>}
                  {!interior && <label className="fld"><span>Zoning class</span><select value={w.zone} onChange={set("zone")}>
                    <option value="">Not known yet: read it from the title deed</option>
                    {(Object.keys(GROUP_LABEL) as ZoneGroup[]).map((g) => <optgroup key={g} label={GROUP_LABEL[g]}>{countryOf("BH").zones.filter((z) => z.group === g).map((z) => <option key={z.code} value={z.code}>{zoneLabel(z)}</option>)}</optgroup>)}
                  </select></label>}
                  <label className="fld"><span>{interior ? "Floor area (m²)" : "Plot area (m²)"}</span><input value={w.plotArea} onChange={set("plotArea")} inputMode="decimal" placeholder={interior ? "From the lease or drawing, e.g. 30" : "From the title deed, if known"} /></label>
                </div>
              </>}
              {w.step === 1 && <>
                <h3>Where is the project today?</h3>
                <p className="wlead">Pick the phase the client is in now. Earlier phases are recorded as done before they joined; we only ask for their documents.</p>
                <ol className="phpick">{phases.map((p, i) => (
                  <li key={i}><button type="button" className={`pp ${i < w.phase ? "before" : ""}`} aria-pressed={i === w.phase} onClick={() => setW({ ...w, phase: i })}>
                    <span className="pnum">{i}</span><b>{p.n}</b><small>{i < w.phase ? "Done before joining" : i === w.phase ? "Joining here" : p.d}</small></button></li>
                ))}</ol>
                <div className="wnote">{w.phase === 0 ? "Starting from the beginning: every gate, revision round and payment runs through DesignEase."
                  : w.phase >= 6 ? `Joining during ${phases[w.phase]?.n.toLowerCase()}. The client goes straight onto the Pro plan, which covers construction, inspections and handover. Design gates are recorded, not billed.`
                  : `Joining at ${phases[w.phase]?.n.toLowerCase()}. Phases 0 to ${w.phase - 1} are recorded as complete. Revision quotas and gate payments start from here.`}</div>
              </>}
              {w.step === 2 && <>
                <h3>Documents from earlier phases</h3>
                <p className="wlead">Drop the whole pack at once and we sort it by file name, or add each one. Mark anything the client does not have as &quot;Later&quot;.</p>
                <label className="drop" style={over ? { borderColor: "var(--blueprint)", background: "var(--blueprint-soft)" } : undefined}
                  onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
                  <input type="file" multiple accept=".pdf,.dwg,.dxf,.ifc,.jpg,.jpeg,.png" onChange={(e) => { addPack(e.target.files); e.target.value = ""; }} />
                  <b>{over ? "Drop to add" : "Drop the document pack, or click to choose files"}</b><span>PDF, DWG, DXF, IFC or images. Saved privately to this project.</span>
                </label>
                {files.length > 0 && (
                  <div className="wnote" style={{ marginTop: 12 }}>
                    <b>Files added ({files.length})</b>
                    <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                      {files.map((f, i) => (
                        <li key={`${f.file.name}-${i}`} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                          <span style={{ flex: "1 1 200px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.file.name}>{f.file.name} <small style={{ color: "var(--ink-3)" }}>{kb(f.file.size)}</small></span>
                          <select aria-label={`Document type for ${f.file.name}`} value={f.need} onChange={(e) => { const next = files.map((x, k) => (k === i ? { ...x, need: e.target.value } : x)); setFiles(next); syncDocs(next); }}>
                            {needs.map((n) => <option key={n.id} value={n.id}>{n.t}</option>)}
                            <option value="other">Other document</option>
                          </select>
                          <button type="button" className="linkb" onClick={() => setFiles(files.filter((_, k) => k !== i))} aria-label={`Remove ${f.file.name}`}>Remove</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {list.length ? <ul className="need">{list.map((n) => (
                  <li key={n.id}>
                    <div className="nd-t"><b>{n.t}{n.req ? "" : <> <em>optional</em></>}</b><small>{n.why}</small>{fileFor(n.id) && <small className="fname">{fileFor(n.id)!.name}</small>}</div>
                    <div className="seg mini" role="group" aria-label={n.t}>
                      <button type="button" aria-pressed={state(n.id) === "have"} onClick={() => setDocs({ ...docs, [n.id]: "have" })}>Have it</button>
                      <button type="button" aria-pressed={state(n.id) === "later"} onClick={() => setDocs({ ...docs, [n.id]: "later" })}>Later</button>
                    </div>
                  </li>
                ))}</ul> : <div className="wnote">Nothing to collect yet. Documents are added phase by phase as the project moves.</div>}
              </>}
              {w.step === 3 && <>
                <h3>What the 3D can show</h3>
                <p className="wlead">{interior ? "The space is only drawn from documents. Anything we don't have stays plain rather than guessed." : "The house is only drawn from documents. Anything we don't have stays plain rather than guessed."}</p>
                <ul className="ready">{layers.map(([n, s, ok]) => <li key={n}><span className={`rd ${ok ? "ok" : ""}`}></span><b>{n}</b><small>{s}</small></li>)}</ul>
                <div className="wnote"><b>Starts as: {mode}.</b> {mode === "Estimated space" ? "The interior 3D shows the space once the floor plans are read; you check the rooms before the client sees it." : mode === "Full model" ? "You review the traced model over the drawings before the client sees it." : mode === "Land only" ? "The client sees the plot and boundary; the house appears when drawings arrive." : "The 3D shows an estimated plot until the survey arrives, then sharpens as each document is read."}</div>
              </>}
              {w.step === 4 && <>
                <h3>Review</h3>
                <dl className="rev">
                  <dt>Project</dt><dd>{w.name}, {w.type.toLowerCase()} ({SCOPES.find(([k]) => k === w.scope)?.[1].toLowerCase()}){w.area ? `, ${w.area}` : ""}{w.block ? ` block ${w.block}` : ""}</dd>
                  <dt>Client</dt><dd>{w.client || "Not added yet"}</dd>
                  <dt>Joins at</dt><dd>Phase {w.phase}, {phases[w.phase]?.n.toLowerCase()}</dd>
                  <dt>Client plan</dt><dd>{w.phase >= 6 ? "Pro, from today" : w.phase >= 5 ? "Designer plan, Pro offered at the construction gate" : "Designer plan"}</dd>
                  <dt>Documents</dt><dd>{files.length ? `${files.length} file${files.length > 1 ? "s" : ""} to upload` : "No files added"}{list.length ? `; ${haveN} of ${list.length} earlier-phase documents received` : ""}</dd>
                  <dt>3D</dt><dd>{mode}</dd>
                </dl>
                {miss.length > 0 && <div className="wnote warnb">Still needed: {miss.map((n) => n.t.toLowerCase()).join(", ")}. The project opens now and these show under &quot;Needs you&quot;.</div>}
              </>}
              {err && <p className="ferr" role="alert">{err}</p>}
            </div>
            <footer className="wfoot">
              <button type="button" className="btn ghostb" hidden={w.step === 0} onClick={() => { setErr(""); setW({ ...w, step: w.step - 1 }); }}>Back</button>
              <button type="button" className="btn" disabled={busy} onClick={next}>{busy ? (busyText || "Creating…") : w.step === 4 ? "Create project" : "Continue"}</button>
            </footer>
            </>}
          </div>
        </div>
      )}
    </>
  );
}
