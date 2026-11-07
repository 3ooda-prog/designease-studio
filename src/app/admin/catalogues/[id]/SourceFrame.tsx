"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { SOURCE_PDF, SOURCES_JSON, type Source, type Sources } from "@/lib/pictureSource";
import "./sourceframe.css";

type Pdf = Awaited<ReturnType<typeof import("@/lib/pdfCatalogue")["openPdf"]>>;
export type Pic = { name: string; label: string };
export type Recut = { from: string; to: string; colours: { base: string; vein: string } };

// one open catalogue PDF and its frames, kept while the review page is open
const cache = new Map<string, Promise<{ pdf: Pdf | null; sources: Sources }>>();
function loadCatalogue(id: string) {
  if (!cache.has(id)) cache.set(id, (async () => {
    const sb = createClient();
    const [{ data: s }, { data: p }] = await Promise.all([
      sb.storage.from("catalogues").download(`${id}/${SOURCES_JSON}`),
      sb.storage.from("catalogues").download(`${id}/${SOURCE_PDF}`),
    ]);
    const sources = s ? (JSON.parse(await s.text()) as Sources) : {};
    if (!p) return { pdf: null, sources };
    const lib = await import("@/lib/pdfCatalogue");
    return { pdf: await lib.openPdf(new File([p], SOURCE_PDF, { type: "application/pdf" })), sources };
  })().catch((e) => { cache.delete(id); throw e; }));
  return cache.get(id)!;
}

const VIEW_W = 1000; // the page is drawn this wide and scaled to fit the dialog
const MIN = 12;      // smallest frame, in points
type Box = [number, number, number, number];
type Drag = { mode: "move" | "new" | string; x: number; y: number; box: Box; prev: Box | null };

// Shows where a catalogue picture was cut from: the page greyed out with the picture's frame in colour. The frame
// can be moved, resized from its edges and corners, or drawn afresh, and the picture re-cut from the PDF.
export default function SourceFrame({ catalogueId, pics, start, readOnly, onClose, onRecut }: {
  catalogueId: string; pics: Pic[]; start: string; readOnly?: boolean;
  onClose: () => void; onRecut: (r: Recut) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(start);
  const [cat, setCat] = useState<{ pdf: Pdf | null; sources: Sources } | null>(null);
  const [err, setErr] = useState("");
  const [page, setPage] = useState<{ n: number; url: string; pw: number; ph: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [busy, setBusy] = useState("");
  const drag = useRef<Drag | null>(null);

  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { loadCatalogue(catalogueId).then(setCat, (e) => setErr(e instanceof Error ? e.message : String(e))); }, [catalogueId]);

  const src: Source | undefined = cat?.sources[name];
  // draw the picture's page whenever the picture (or the page being looked at) changes
  async function show(n: number) {
    if (!cat?.pdf) return;
    const lib = await import("@/lib/pdfCatalogue");
    const img = await lib.pageImage(cat.pdf, n, VIEW_W);
    setPage({ n, ...img });
  }
  useEffect(() => {
    if (!cat?.pdf || !src) return;
    let live = true;
    import("@/lib/pdfCatalogue").then((lib) => lib.pageImage(cat.pdf!, src.page, VIEW_W)).then((img) => { if (live) { setPage({ n: src.page, ...img }); setBox(src.box); } });
    return () => { live = false; };
  }, [cat, src]);

  // pointer position on the page, in PDF points
  const at = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect(), kx = page!.pw / r.width, ky = page!.ph / r.height;
    return [Math.min(page!.pw, Math.max(0, (e.clientX - r.left) * kx)), Math.min(page!.ph, Math.max(0, (e.clientY - r.top) * ky))];
  };
  function down(e: React.PointerEvent, mode: string) {
    if (readOnly || !page) return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    const b: Box = mode === "new" || !box ? [x, y, x, y] : box;
    drag.current = { mode, x, y, box: b, prev: box };
    if (mode === "new") setBox(b);
  }
  const onHandle = (e: React.PointerEvent<HTMLElement>) => down(e, e.currentTarget.dataset.h ?? "move");
  function move(e: React.PointerEvent) {
    const d = drag.current; if (!d || !page) return;
    const [x, y] = at(e), dx = x - d.x, dy = y - d.y;
    let [x0, y0, x1, y1] = d.box;
    if (d.mode === "move") {
      const w = x1 - x0, h = y1 - y0;
      x0 = Math.min(page.pw - w, Math.max(0, x0 + dx)); y0 = Math.min(page.ph - h, Math.max(0, y0 + dy));
      x1 = x0 + w; y1 = y0 + h;
    } else if (d.mode === "new") {
      [x0, x1] = [Math.min(d.x, x), Math.max(d.x, x)]; [y0, y1] = [Math.min(d.y, y), Math.max(d.y, y)];
    } else {
      if (d.mode.includes("w")) x0 = Math.min(x1 - MIN, x0 + dx);
      if (d.mode.includes("e")) x1 = Math.max(x0 + MIN, x1 + dx);
      if (d.mode.includes("n")) y0 = Math.min(y1 - MIN, y0 + dy);
      if (d.mode.includes("s")) y1 = Math.max(y0 + MIN, y1 + dy);
    }
    setBox([Math.max(0, x0), Math.max(0, y0), Math.min(page.pw, x1), Math.min(page.ph, y1)]);
  }
  // a short drag on the page is a slip (a missed handle, a click), not a new frame: the frame stays as it was
  const NEW_MIN_PX = 24;
  const up = () => {
    const d = drag.current; drag.current = null;
    const r = stage.current?.getBoundingClientRect(), px = r && page ? r.width / page.pw : 1;
    setBox((b) => {
      if (!b) return b;
      const small = d?.mode === "new" ? (b[2] - b[0]) * px < NEW_MIN_PX || (b[3] - b[1]) * px < NEW_MIN_PX : b[2] - b[0] < MIN || b[3] - b[1] < MIN;
      return small ? d?.prev ?? (src && page?.n === src.page ? src.box : null) : b;
    });
  };
  // the arrow keys nudge the frame a point at a time (ten with shift)
  function key(e: React.KeyboardEvent) {
    if (readOnly || !box || !page) return;
    const s = e.shiftKey ? 10 : 1, d = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const w = box[2] - box[0], h = box[3] - box[1];
    const x0 = Math.min(page.pw - w, Math.max(0, box[0] + d[0])), y0 = Math.min(page.ph - h, Math.max(0, box[1] + d[1]));
    setBox([x0, y0, x0 + w, y0 + h]);
  }

  const changed = !!(box && src && (page?.n !== src.page || box.some((v, i) => Math.abs(v - src.box[i]) > 0.5)));
  async function save() {
    if (!cat?.pdf || !box || !page || !src) return;
    setBusy("Cutting the picture again…"); setErr("");
    try {
      const lib = await import("@/lib/pdfCatalogue");
      const next: Source = { ...src, page: page.n, box, pw: page.pw, ph: page.ph };
      const cut = await lib.cutFrame(cat.pdf, next);
      // a new name, so the old picture (and any cached copy of it) is never shown for the new frame
      const dot = name.lastIndexOf("."), stem = (dot > 0 ? name.slice(0, dot) : name).replace(/-reframed-[a-z0-9]+$/, "");
      const to = `${stem}-reframed-${Date.now().toString(36)}.jpg`;
      const sb = createClient();
      const { error } = await sb.storage.from("product-images").upload(`${catalogueId}/${to}`, cut.blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      const sources = { ...cat.sources, [to]: next }, updated = { pdf: cat.pdf, sources };
      await sb.storage.from("catalogues").upload(`${catalogueId}/${SOURCES_JSON}`, new Blob([JSON.stringify(sources)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
      cache.set(catalogueId, Promise.resolve(updated)); setCat(updated);
      setBusy("Saving…");
      await onRecut({ from: name, to, colours: cut.colours });
      setName(to); setBusy(""); ref.current?.close();
    } catch (e) {
      setErr(`Couldn't re-cut it: ${(e as { message?: string })?.message ?? e}`); setBusy("");
    }
  }

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <dialog ref={ref} className="sf" onClose={onClose} aria-label="Where this picture was cut from">
      <div className="sf-head">
        <div>
          <h2>Where this picture came from</h2>
          <p>{readOnly ? "The page it was cut from, with the picture's frame in colour." : "The page it was cut from. Drag the frame to move it, pull its edges or corners to resize it, or drag on the page to draw a new one. Arrow keys nudge it."}</p>
        </div>
        <button type="button" className="linkb" onClick={() => ref.current?.close()}>Close</button>
      </div>
      {pics.length > 1 && (
        <div className="sf-pics" role="group" aria-label="Pictures of this product">
          {pics.map((p) => (
            <button key={p.name} type="button" aria-pressed={p.name === name} onClick={() => { setName(p.name); setPage(null); setBox(null); }}>
              <img src={createClient().storage.from("product-images").getPublicUrl(`${catalogueId}/${p.name}`).data.publicUrl} alt="" /><span>{p.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="sf-body">
        {err ? <p className="auth-msg err" role="alert">{err}</p>
          : !cat ? <p className="empty">Opening the catalogue PDF…</p>
          : !cat.pdf ? <p className="empty">The catalogue PDF wasn&apos;t kept with this upload. Catalogues read from a PDF from now on keep it, so their pictures can be seen on the page and re-framed.</p>
          : !src ? <p className="empty">There&apos;s no record of where this picture was cut from. It may have come in a zip made outside the PDF reader.</p>
          : !page ? <p className="empty">Drawing page {src.page}…</p>
          : (
            <div className="sf-stage" ref={stage} style={{ aspectRatio: `${page.pw} / ${page.ph}`, ["--ar" as string]: page.pw / page.ph }} onPointerDown={(e) => down(e, "new")} onPointerMove={move} onPointerUp={(e) => { move(e); up(); }} onPointerCancel={up}>
              <img className="sf-page" src={page.url} alt={`Page ${page.n} of the catalogue`} draggable={false} />
              {box && (
                <div className={`sf-frame${readOnly ? " ro" : ""}`} tabIndex={0} onKeyDown={key} aria-label="Picture frame"
                  style={{ left: pct(box[0], page.pw), top: pct(box[1], page.ph), width: pct(box[2] - box[0], page.pw), height: pct(box[3] - box[1], page.ph),
                    backgroundImage: `url(${page.url})`, backgroundSize: `${(page.pw / Math.max(1, box[2] - box[0])) * 100}% ${(page.ph / Math.max(1, box[3] - box[1])) * 100}%`,
                    backgroundPosition: `${box[2] - box[0] >= page.pw ? 0 : (box[0] / (page.pw - (box[2] - box[0]))) * 100}% ${box[3] - box[1] >= page.ph ? 0 : (box[1] / (page.ph - (box[3] - box[1]))) * 100}%` }}
                  onPointerDown={(e) => down(e, "move")}>
                  {!readOnly && ["n", "s", "e", "w", "nw", "ne", "sw", "se"].map((h) => <i key={h} className={`h ${h}`} data-h={h} onPointerDown={onHandle} />)}
                </div>
              )}
            </div>
          )}
      </div>
      <div className="sf-foot">
        {page && cat?.pdf && <span className="sf-turn">
          <button type="button" className="btn sm ghostb" disabled={page.n <= 1 || !!busy} onClick={() => show(page.n - 1)}>Previous page</button>
          <span className="prog">Page {page.n} of {cat.pdf.numPages}</span>
          <button type="button" className="btn sm ghostb" disabled={page.n >= cat.pdf.numPages || !!busy} onClick={() => show(page.n + 1)}>Next page</button>
        </span>}
        {busy && <span className="prog" role="status">{busy}</span>}
        {!readOnly && src && <>
          <button type="button" className="btn sm ghostb" disabled={!changed || !!busy} onClick={() => { if (src.page !== page?.n) show(src.page); setBox(src.box); }}>Reset</button>
          <button type="button" className="btn sm" disabled={!changed || !!busy} onClick={save}>Use this frame</button>
        </>}
      </div>
    </dialog>
  );
}
