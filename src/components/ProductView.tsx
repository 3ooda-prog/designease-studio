"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { borrowFrom, colours, isCloseUp, primaryImage, sortVariants, tintImage, type Variant } from "@/lib/variants";
import { drawFace, hexFromName } from "@/lib/tileFace";
import { layoutLabel, PATTERN_LABEL, type Layout } from "@/lib/layout";
import Tile3D, { LIGHT_LABEL, parseSize, PLACE_LABEL, type TileLight, type TilePlace } from "./Tile3D";
import "./product.css";

export type MarketProduct = {
  id: string; serial_id: string; name: string; description: string | null; category: string; material_type: string | null;
  finish: string[]; thickness_mm: number[]; size_options: string[]; slip_rating: string | null; edge_rating: string | null;
  price: number | null; price_unit: string; price_status: "confirmed" | "estimated" | "tbc"; brand: string | null; origin: string | null;
  country_of_origin: string | null; packaging: string | null; certifications: string[]; images: string[]; variants: Variant[];
  render: { base?: string; hex?: string } | null; is_published?: boolean; layout?: Layout | null;
};

const PRICE_LABEL = { confirmed: "Confirmed", estimated: "Estimated", tbc: "Price TBC" };
export const PriceTag = ({ s }: { s: MarketProduct["price_status"] }) => <span className={`ptag ${s}`}>{PRICE_LABEL[s]}</span>;
const priceText = (p: MarketProduct) => (p.price_status === "tbc" || p.price == null ? "Price to be confirmed" : `BD ${Number(p.price).toFixed(3)} per ${p.price_unit}`);

// The lead picture is always a close-up of the tile, so every card reads the same: the colour's own close-up or laid
// sample, another colour's close-up recoloured (marked approximate), a close-up cropped from the catalogue, or a drawn
// one from the product's pattern and colour. Room scenes only appear as extra pictures in the product view.

function useVariantImage(p: MarketProduct, v: Variant | undefined) {
  const borrowed = v ? borrowFrom(v, p.variants) : null;
  const photo = borrowed ? (borrowed.face ?? borrowed.sample) : primaryImage(v, p.images.filter(isCloseUp));
  const closeUp = photo && (borrowed || v?.face || v?.sample || isCloseUp(photo)) ? photo : null;
  // drawn in the browser only (it needs a canvas); the server renders the empty frame
  const client = useSyncExternalStore(noop, () => true, () => false);
  const colour = v?.hex ?? p.render?.hex ?? p.render?.base ?? hexFromName(`${v?.colour ?? ""} ${p.name}`);
  const drawn = useMemo(() => (client && !closeUp ? drawFace(p.render ?? {}, colour, p.serial_id || p.name) : null), [client, closeUp, colour, p.render, p.serial_id, p.name]);
  const r = useTinted(v, borrowed, closeUp);
  return closeUp ? r : { src: drawn, approximate: false, tiled: false, drawn: true };
}
const noop = () => () => {};

function useTinted(v: Variant | undefined, borrowed: Variant | null, src: string | null) {
  // a laid sample is a repeating pattern: shown tiled it stays sharp however small the catalogue printed it
  const tiled = !!src && src === (borrowed ? (borrowed.face ? null : borrowed.sample) : (v?.face ? null : v?.sample));
  const [tinted, setTinted] = useState<{ key: string; url: string } | null>(null);
  const key = `${src}|${v?.hex}`;
  useEffect(() => {
    if (!borrowed || !src || !v?.hex) return;
    let live = true;
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => { try { const url = tintImage(img, v.hex!).toDataURL("image/jpeg", 0.9); if (live) setTinted({ key, url }); } catch { /* cross-origin image: keep the original */ } };
    img.src = src;
    return () => { live = false; };
  }, [borrowed, src, v?.hex, key]);
  return { src: borrowed && tinted?.key === key ? tinted.url : src, approximate: !!borrowed, tiled, drawn: false };
}

// A tile close-up fills the square without cutting a tile: a near-square picture is cropped lightly, but a long one
// (a 20x120 plank, or a laid sample of several long tiles) is shown whole, repeated along its short side as many
// times as it takes to fill the frame. Repeating a laid sample tile by tile would split tiles at the photo's edges.
function Picture({ src, alt, tile }: { src: string; alt: string; tile: boolean; tiled?: boolean }) {
  const [ratio, setRatio] = useState<{ src: string; r: number } | null>(null);
  const r = ratio?.src === src ? ratio.r : null;
  const img = <img src={src} alt={alt} loading="lazy" onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setRatio({ src, r: i.naturalWidth / i.naturalHeight }); }} />;
  if (!tile || r == null || (r < 1.25 && r > 0.8)) return img;
  const wide = r >= 1, n = Math.max(1, Math.round(wide ? r : 1 / r));
  // between 1.25:1 and 1.5:1 one whole copy fits: shown entire on the frame's background
  if (n === 1) return <img src={src} alt={alt} style={{ objectFit: "contain" }} />;
  return <div className="stacked" role="img" aria-label={alt} style={{ backgroundImage: `url("${src}")`, backgroundSize: wide ? `100% ${100 / n}%` : `${100 / n}% 100%`, backgroundRepeat: wide ? "repeat-y" : "repeat-x" }} />;
}

function Swatch({ v, img }: { v: Variant; img?: string | null }) {
  return <i style={{ background: v.hex ?? (img ? `center/cover url(${img})` : "var(--sunk)") }} />;
}

export function ProductCard({ p, onOpen }: { p: MarketProduct; onOpen: (p: MarketProduct, variantKey?: string) => void }) {
  const cs = colours(p.variants);
  const [sel, setSel] = useState(cs[0]?.key);
  const v = p.variants.find((x) => x.key === sel);
  const { src, drawn } = useVariantImage(p, v);
  return (
    <div className="mk-card" role="button" tabIndex={0} onClick={() => onOpen(p, sel)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(p, sel); } }} aria-label={`${p.name}, details`}>
      <div className="mk-img">
        {src ? <Picture src={src} tile={!drawn} alt="" /> : <div style={{ width: "100%", height: "100%", background: v?.hex ?? p.render?.base ?? "var(--sunk)" }} />}
        <span className="tag"><PriceTag s={p.price_status} /></span>
        {drawn && src && <span className="mk-drawn" title="Drawn from the product's colour and pattern; close-up photo to come">Illustration</span>}
      </div>
      <div className="mk-body">
        <b>{p.name}</b>
        <small>{[p.material_type, p.size_options[0], p.brand].filter(Boolean).join(" · ")}</small>
        {cs.length > 0 && (
          <div className="mk-sw" onClick={(e) => e.stopPropagation()}>
            {cs.slice(0, 8).map((c) => (
              <button key={c.key} type="button" title={c.colour} aria-label={c.colour} aria-pressed={c.key === sel} className={c.face || c.sample ? "" : "approx"}
                style={{ background: c.hex ?? "var(--sunk)" }} onClick={() => setSel(c.key)} onMouseEnter={() => setSel(c.key)} />
            ))}
            {cs.length > 8 && <span className="more">+{cs.length - 8}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function ProductDialog({ p, initial, onClose }: { p: MarketProduct | null; initial?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (p && !d.open) d.showModal(); if (!p && d.open) d.close(); }, [p]);
  return (
    <dialog ref={ref} className="pd" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-label={p?.name ?? "Product"}>
      {p && <DialogBody key={p.id} p={p} initial={initial} onClose={onClose} />}
    </dialog>
  );
}

function DialogBody({ p, initial, onClose }: { p: MarketProduct; initial?: string; onClose: () => void }) {
  const all = useMemo(() => sortVariants(p.variants), [p.variants]);
  const cs = colours(all);
  const start = all.find((v) => v.key === initial) ?? cs[0];
  const [colour, setColour] = useState(start?.colour);
  const styles = all.filter((v) => v.colour === colour);
  const [styleKey, setStyleKey] = useState(start?.key);
  const v = styles.find((s) => s.key === styleKey) ?? styles[0];
  const { src, approximate, tiled, drawn } = useVariantImage(p, v);
  // the close-up first, then this colour's laid sample and room scenes, then the product's other pictures
  const shots = [...new Set([src, v?.face, v?.sample, ...(v?.rooms ?? []), ...p.images.filter((i) => !all.some((o) => o !== v && (o.face === i || o.sample === i)))].filter((x): x is string => !!x))];
  const [shot, setShot] = useState<string | null>(null);
  const shown = shot && shots.includes(shot) ? shot : src;
  const sizes = p.size_options.join(", ");
  // the tile in 3D, from what the catalogue states: its sizes, thicknesses and finishes, and the close-up on its face
  const sizeList = p.size_options.map((s) => ({ s, cm: parseSize(s) })).filter((x): x is { s: string; cm: [number, number] } => !!x.cm);
  const [view, setView] = useState<"3d" | "photo">(sizeList.length ? "3d" : "photo");
  const [place, setPlace] = useState<TilePlace>("turn");
  const [light, setLight] = useState<TileLight>("day");
  const [size, setSize] = useState(sizeList.find((x) => Math.max(...x.cm) <= 130)?.s ?? sizeList[0]?.s);
  const [thick, setThick] = useState(p.thickness_mm[0] ?? 10);
  const [finish, setFinish] = useState(p.finish[0] ?? "Matt");
  const cm = sizeList.find((x) => x.s === size)?.cm;
  // a laid sample goes to 3D too, with its tile count so one tile can be cut from it; a drawn illustration shows
  // several tiles, so the 3D face takes the colour instead
  const face3d = src && !drawn ? src : null;
  const lent = v ? borrowFrom(v, p.variants) ?? v : null;
  const sampleTiles = tiled ? lent?.sample_tiles ?? null : null;
  // the 3D view redraws only when one of these values changes, so a fresh object each render is fine
  const spec = cm ? { image: face3d, sampleTiles, widthCm: cm[0], heightCm: cm[1], thicknessMm: thick, finish, base: v?.hex ?? p.render?.base ?? null } : null;

  return (
    <div className="pd-in">
      <div className="pd-gal">
        <div className="pd-main">
          {spec && view === "3d" ? <Tile3D spec={spec} place={place} light={light} />
            : shown ? <Picture src={shown} tile={!drawn && (shown === src || shown === v?.face || shown === v?.sample)} alt={`${p.name}${v ? `, ${v.colour}` : ""}`} /> : <div style={{ width: "100%", height: "100%", background: v?.hex ?? "var(--sunk)" }} />}
          {view === "photo" && approximate && shown === src && <span className="note-ap">Colour approximated from another colour&apos;s photo</span>}
          {view === "photo" && drawn && shown === src && <span className="note-ap">Drawn from the product&apos;s colour and pattern; close-up photo to come</span>}
          {spec && (
            <div className="pd-view seg" role="group" aria-label="How to show it">
              <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button>
              <button type="button" aria-pressed={view === "photo"} onClick={() => setView("photo")}>Photos</button>
            </div>
          )}
        </div>
        {spec && view === "3d" && (
          <div className="pd-3dbar">
            <label><span>Show it</span><select value={place} onChange={(e) => setPlace(e.target.value as TilePlace)}>{(Object.keys(PLACE_LABEL) as TilePlace[]).map((k) => <option key={k} value={k}>{k === "turn" ? "Turning" : `On a ${PLACE_LABEL[k].toLowerCase()}`}</option>)}</select></label>
            <div className="seg pd-light" role="group" aria-label="Light">{(Object.keys(LIGHT_LABEL) as TileLight[]).map((k) => <button key={k} type="button" aria-pressed={light === k} onClick={() => setLight(k)}><i className={`lt-${k}`} aria-hidden="true" />{LIGHT_LABEL[k]}</button>)}</div>
            {sizeList.length > 1 ? <label><span>Size</span><select value={size} onChange={(e) => setSize(e.target.value)}>{sizeList.map((x) => <option key={x.s} value={x.s}>{x.cm[0]} × {x.cm[1]} cm</option>)}</select></label> : <span>{cm![0]} × {cm![1]} cm</span>}
            {p.thickness_mm.length > 1 ? <label><span>Thickness</span><select value={thick} onChange={(e) => setThick(Number(e.target.value))}>{p.thickness_mm.map((t) => <option key={t} value={t}>{t} mm</option>)}</select></label> : <span>{thick} mm</span>}
            {p.finish.length > 1 ? <label><span>Finish</span><select value={finish} onChange={(e) => setFinish(e.target.value)}>{p.finish.map((f) => <option key={f}>{f}</option>)}</select></label> : <span>{finish}</span>}
            <small>{face3d ? "Drag to turn it." : "No close-up photo yet: shown in the product's colour."}</small>
          </div>
        )}
        {view === "photo" && shots.length > 1 && (
          <div className="pd-thumbs">
            {shots.map((s) => <button key={s} type="button" aria-pressed={s === shown} onClick={() => setShot(s)} aria-label="Show this picture"><img src={s} alt="" /></button>)}
          </div>
        )}
      </div>
      <div className="pd-info">
        <div className="pd-top">
          <div><h2>{p.name}</h2><p>{[p.brand, p.serial_id].filter(Boolean).join(" · ")}</p></div>
          <button type="button" className="pd-close" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className="pd-price"><b>{priceText(p)}</b><PriceTag s={p.price_status} /></div>
        {cs.length > 0 && (
          <div>
            <div className="pd-lab">Colour{v ? `: ${v.colour}` : ""}</div>
            <div className="pd-sw">
              {cs.map((c) => (
                <button key={c.key} type="button" aria-pressed={c.colour === colour} className={c.face || c.sample ? "" : "approx"} onClick={() => { setColour(c.colour); setStyleKey(c.key); setShot(null); }}>
                  <Swatch v={c} img={c.face} />{c.colour}
                </button>
              ))}
            </div>
          </div>
        )}
        {styles.length > 1 && (
          <div>
            <div className="pd-lab">Style</div>
            <div className="pd-styles">{styles.map((s) => <button key={s.key} type="button" aria-pressed={s.key === v?.key} onClick={() => { setStyleKey(s.key); setShot(null); }}>{s.style}</button>)}</div>
          </div>
        )}
        {p.description && <p className="pd-desc">{p.description}</p>}
        <dl className="pd-specs">
          {p.material_type && <><dt>Material</dt><dd>{p.material_type}</dd></>}
          {p.finish.length > 0 && <><dt>Finish</dt><dd>{p.finish.join(", ")}</dd></>}
          {p.layout && <><dt>Sold as</dt><dd>{layoutLabel({ ...p.layout, laying_patterns: [] })}</dd></>}
          {p.layout && p.layout.laying_patterns.length > 0 && <><dt>Can be laid</dt><dd>{p.layout.laying_patterns.map((x) => PATTERN_LABEL[x]).join(", ")}</dd></>}
          {sizes && <><dt>Sizes</dt><dd>{sizes}</dd></>}
          {p.thickness_mm.length > 0 && <><dt>Thickness</dt><dd>{p.thickness_mm.join(", ")} mm</dd></>}
          {p.slip_rating && <><dt>Slip rating</dt><dd>{p.slip_rating}</dd></>}
          {p.edge_rating && <><dt>Edge</dt><dd>{p.edge_rating}</dd></>}
          {(p.country_of_origin || p.origin) && <><dt>Origin</dt><dd>{p.country_of_origin ?? p.origin}</dd></>}
          {p.packaging && <><dt>Packaging</dt><dd>{p.packaging}</dd></>}
          {v && v.codes.length > 0 && <><dt>Supplier codes</dt><dd>{v.codes.join(", ")}</dd></>}
          {v?.hex && <><dt>Colour value</dt><dd>{v.hex}{v.hex_source === "photo" ? ", read from the photo" : v.hex_source === "catalogue" ? ", from the catalogue" : ""}</dd></>}
          {p.certifications.length > 0 && <><dt>Certifications</dt><dd>{p.certifications.join(", ")}</dd></>}
        </dl>
      </div>
    </div>
  );
}
