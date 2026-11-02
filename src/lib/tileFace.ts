"use client";
// A drawn close-up of a tile for products that have no close-up photo yet (demo products, or catalogue products
// read before close-ups were cropped). Same pattern kinds as the 3D engine's tile textures, so a marketplace card and
// the finishes plan agree. Shown as an illustration, never passed off as a photo.

export type FaceSpec = { kind?: string; base?: string; hex?: string; vein?: number; veinCol?: string; tw?: number; th?: number };

// colour words in product names, for rows read without a colour value
const NAMED: [RegExp, string][] = [
  [/\b(snow|white|bianco|blanc)\b/i, "#EEEBE5"], [/\b(ivory|cream|crema|beige|bone)\b/i, "#E6DCC8"], [/\b(sand|sabbia|almond)\b/i, "#D6C6A8"],
  [/\b(nut|noce|walnut|brown|marrone|cocoa|mocha|tobacco)\b/i, "#7A5B43"], [/\b(clay|terra|terracotta|cotto|rust|red)\b/i, "#A8644A"],
  [/\b(taupe|greige|mink)\b/i, "#A79C90"], [/\b(grey|gray|grigio|silver|ash|cement|concrete|stone)\b/i, "#A9A7A2"], [/\b(smoke|graphite|anthracite|charcoal|slate)\b/i, "#4A4A48"],
  [/\b(black|nero|noir|ebony)\b/i, "#232323"], [/\b(green|sage|olive|verde)\b/i, "#7E8C6E"], [/\b(blue|navy|azure|blu)\b/i, "#3E5A78"], [/\b(gold|oro|honey|amber)\b/i, "#C9A66B"], [/\b(pink|rose|blush)\b/i, "#D9B4A8"],
];
export const hexFromName = (name: string) => NAMED.find(([re]) => re.test(name))?.[1] ?? null;

function rng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function shade(hex: string, a: number) {
  const n = parseInt(hex.replace("#", ""), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = a < 0 ? 0 : 255, p = Math.abs(a);
  r = Math.round((f - r) * p + r); g = Math.round((f - g) * p + g); b = Math.round((f - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

const cache = new Map<string, string>();

// A square close-up showing a few whole tiles at their real proportions, with grout. Returns a JPEG data URL.
export function drawFace(spec: FaceSpec, colour: string | null, seedText: string, size = 640): string {
  const base = /^#[0-9a-f]{6}$/i.test(colour ?? "") ? colour! : /^#[0-9a-f]{6}$/i.test(spec.hex ?? spec.base ?? "") ? (spec.hex ?? spec.base)! : "#D9D4CB";
  const kind = spec.kind ?? "plain";
  const key = `${kind}|${base}|${spec.vein}|${spec.veinCol}|${spec.tw}|${spec.th}|${seedText}|${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const r = rng([...seedText].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7));
  // about 1.2 m of wall in view, fewer tiles for big formats so the pattern reads
  const tw = spec.tw && spec.tw > 0 ? spec.tw : 0.6, th = spec.th && spec.th > 0 ? spec.th : 0.6;
  const view = Math.min(1.2, Math.max(tw, th) * 2.2);
  const pw = size * tw / view, ph = size * th / view;
  const noGrout = ["slat", "fluted", "micro"].includes(kind);
  const grout = kind === "wood" ? "rgba(70,45,25,.38)" : "rgba(255,255,255,.75)";
  const gw = noGrout ? 0 : Math.max(1.5, size * 0.004);
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  for (let j = 0; j * ph < size; j++) {
    const off = kind === "wood" ? ((j * 0.37) % 1) * pw : 0;
    for (let i = -1; i * pw < size; i++) {
      const ox = i * pw + off, oy = j * ph;
      x.save(); x.beginPath(); x.rect(ox, oy, pw, ph); x.clip();
      const v = kind === "micro" ? 0 : (r() - 0.5) * (kind === "zellige" ? 0.3 : kind === "wood" ? 0.18 : kind === "gloss" ? 0.1 : 0.06);
      x.fillStyle = shade(base, v); x.fillRect(ox, oy, pw, ph);
      if (kind === "marble") {
        const vl = spec.vein ?? 2, vc = spec.veinCol || "105,98,92", amp = [0.4, 0.55, 1, 1.45][vl] ?? 1;
        for (let k = 0; k < 3; k++) { const g = x.createRadialGradient(ox + r() * pw, oy + r() * ph, 0, ox + r() * pw, oy + r() * ph, pw * 0.7); g.addColorStop(0, `rgba(${vc},.10)`); g.addColorStop(1, `rgba(${vc},0)`); x.fillStyle = g; x.fillRect(ox, oy, pw, ph); }
        const nv = [1, 2, 4, 6][vl] ?? 3;
        for (let k = 0; k < nv; k++) {
          x.beginPath(); x.moveTo(ox - pw * 0.1, oy + r() * ph);
          x.bezierCurveTo(ox + pw * 0.3, oy + r() * ph, ox + pw * 0.6, oy + r() * ph, ox + pw * 1.1, oy + r() * ph);
          x.strokeStyle = `rgba(${vc},${Math.min(0.9, (0.18 + r() * 0.25) * amp)})`; x.lineWidth = 0.8 + r() * (k === 0 ? 2 + vl : 1.6); x.stroke();
        }
      } else if (kind === "wood") {
        for (let k = 0; k < 16; k++) { x.beginPath(); const y0 = oy + (k + 0.5) * ph / 16; x.moveTo(ox, y0); for (let s = 0; s <= 12; s++) x.lineTo(ox + s * pw / 12, y0 + Math.sin(s * 0.9 + k) * 1.6 * r()); x.strokeStyle = `rgba(85,52,28,${0.08 + r() * 0.12})`; x.lineWidth = 0.8 + r(); x.stroke(); }
      } else if (kind === "fluted" || kind === "slat") {
        const n = Math.max(4, Math.round(pw / (size * 0.05))), fw = pw / n;
        for (let k = 0; k < n; k++) { const g = x.createLinearGradient(ox + k * fw, 0, ox + (k + 1) * fw, 0); g.addColorStop(0, "rgba(0,0,0,.26)"); g.addColorStop(0.35, "rgba(255,255,255,.16)"); g.addColorStop(0.7, "rgba(0,0,0,.02)"); g.addColorStop(1, "rgba(0,0,0,.3)"); x.fillStyle = g; x.fillRect(ox + k * fw, oy, fw, ph); }
      } else if (kind === "terrazzo") {
        const pal = ["#8E8172", "#B9A58A", "#6E6A66", "#F2EDE5", "#A0563A", "#4F5B63"];
        for (let k = 0; k < 160; k++) { x.fillStyle = pal[Math.floor(r() * pal.length)]; x.globalAlpha = 0.55 + r() * 0.45; x.beginPath(); const s = 1.5 + r() * 6; x.ellipse(ox + r() * pw, oy + r() * ph, s, s * (0.5 + r() * 0.6), r() * 3, 0, 6.3); x.fill(); }
        x.globalAlpha = 1;
      } else if (kind === "gloss" || kind === "zellige") {
        const g = x.createLinearGradient(ox, oy, ox + pw, oy + ph); g.addColorStop(0, "rgba(255,255,255,.22)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.08)"); x.fillStyle = g; x.fillRect(ox, oy, pw, ph);
      }
      // fine surface grain so plain tiles don't read as flat colour
      for (let k = 0; k < (pw * ph) / 260; k++) { x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.05)"; x.fillRect(ox + r() * pw, oy + r() * ph, 1.4, 1.4); }
      x.restore();
      if (gw) { x.strokeStyle = grout; x.lineWidth = gw; x.strokeRect(ox, oy, pw, ph); }
    }
  }
  const url = c.toDataURL("image/jpeg", 0.88);
  cache.set(key, url);
  return url;
}
