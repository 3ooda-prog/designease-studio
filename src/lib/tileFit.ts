// Fits a catalogue picture onto one tile of a known size, for the 3D views and the finishes plan.
//
// Catalogue pictures rarely match the tile as listed: a 20x120 plank is usually photographed lying flat (wide) while
// its size is written upright, a laid sample shows several tiles with grout between them, a mosaic sheet sold as one
// piece may be marked as a sample of many sticks, and many cut-outs carry a white page margin. Stretching or
// centre-cropping such a picture onto a tile shows the wrong cut, or a face that is mostly white page.

type Src = CanvasImageSource & { width: number; height: number };
export type Grid = { tiles: [number, number]; rotate: boolean };

// 0 when two proportions agree; grows with the ratio between them
const off = (a: number, b: number) => Math.abs(Math.log(a / b));

/** What the picture holds: across x down tiles, and whether a tile in it lies turned a quarter from the size listed.
 *  A "sample" whose whole picture has the product's own proportions (and whose cells don't) is one sheet. */
export function gridOf(imgW: number, imgH: number, tw: number, th: number, tiles?: [number, number] | null): Grid {
  const A = imgW / imgH, t = tw / th;
  let [a, d] = tiles && tiles[0] > 0 && tiles[1] > 0 ? tiles : [1, 1];
  const fit = (x: number, y: number) => { const cell = A * y / x; return Math.min(off(cell, t), off(cell, 1 / t)); };
  if (a * d > 1 && fit(a, d) > 0.2) {
    // the stated count doesn't match the picture: one sheet when the whole picture has the product's proportions,
    // else the count nearest the stated one whose cells have the tile's proportions
    if (fit(1, 1) < 0.15) [a, d] = [1, 1];
    else {
      let best: [number, number, number] = [a, d, Infinity];
      for (let x = 1; x <= 12; x++) for (let y = 1; y <= 12; y++) {
        if (x * y < 2) continue;
        const score = fit(x, y) + 0.02 * Math.abs(x * y - a * d);
        if (score < best[2]) best = [x, y, score];
      }
      if (fit(best[0], best[1]) < 0.2) [a, d] = [best[0], best[1]];
    }
  }
  const cell = A * d / a;
  // a square tile never needs turning; otherwise turn when the cell matches the turned tile better
  const rotate = off(t, 1) > 0.08 && off(cell, 1 / t) < off(cell, t);
  return { tiles: [a, d], rotate };
}

/** The area of a picture that is page rather than product: near-uniform light bands along its edges. */
export function trimBox(img: Src): [number, number, number, number] {
  const W = img.width, H = img.height, full: [number, number, number, number] = [0, 0, W, H];
  const k = Math.min(1, 256 / Math.max(W, H)), w = Math.max(4, Math.round(W * k)), h = Math.max(4, Math.round(H * k));
  let px: Uint8ClampedArray;
  try {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0, w, h);
    px = x.getImageData(0, 0, w, h).data;
  } catch { return full; } // a picture from another site without CORS can't be read: used as it is
  const at = (i: number, j: number) => { const o = (j * w + i) * 4; return [px[o], px[o + 1], px[o + 2]]; };
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  // the page colour: the brightest corner, and only when it is near white
  const bg = corners.sort((p, q) => q[0] + q[1] + q[2] - (p[0] + p[1] + p[2]))[0];
  if (Math.min(...bg) < 215) return full;
  const isBg = (i: number, j: number) => { const p = at(i, j); return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) < 36; };
  const rowBg = (j: number, i0: number, i1: number) => { let n = 0; for (let i = i0; i < i1; i++) n += +isBg(i, j); return n / Math.max(1, i1 - i0) > 0.9; };
  const colBg = (i: number, j0: number, j1: number) => { let n = 0; for (let j = j0; j < j1; j++) n += +isBg(i, j); return n / Math.max(1, j1 - j0) > 0.9; };
  let t = 0, b = h, l = 0, r = w;
  // at most 40% from any side, so a pale tile is never trimmed away
  while (t < h * 0.4 && rowBg(t, l, r)) t++;
  while (b > h * 0.6 && rowBg(b - 1, l, r)) b--;
  while (l < w * 0.4 && colBg(l, t, b)) l++;
  while (r > w * 0.6 && colBg(r - 1, t, b)) r--;
  // an irregular cut-out (an opus pattern, a hexagon sheet) still shows page in its corners: close in evenly until
  // no corner is page, at most a quarter from each side
  const lim = Math.round(Math.min(w, h) * 0.25);
  for (let s = 0; s < lim && [isBg(l, t), isBg(r - 1, t), isBg(l, b - 1), isBg(r - 1, b - 1)].some(Boolean); s++) { l++; t++; r--; b--; }
  if (t === 0 && b === h && l === 0 && r === w) return full;
  return [Math.floor(l / k), Math.floor(t / k), Math.ceil(r / k), Math.ceil(b / k)];
}

// lines across a profile that stand out from their surroundings: grout between tiles
function joints(p: number[]) {
  const n = p.length, dev = p.map((v, i) => {
    const win = p.slice(Math.max(0, i - 4), i + 5).sort((x, y) => x - y);
    return Math.abs(v - win[win.length >> 1]);
  });
  const typical = [...dev].sort((x, y) => x - y)[n >> 1];
  const cut = Math.max(5, typical * 4);
  return dev.map((v) => v > cut);
}
// the stretch between joints nearest the middle that is nearly as long as the longest one
function middleRun(isJoint: boolean[]) {
  const runs: [number, number][] = [];
  let s = -1;
  isJoint.forEach((j, i) => { if (!j && s < 0) s = i; if (j && s >= 0) { runs.push([s, i]); s = -1; } });
  if (s >= 0) runs.push([s, isJoint.length]);
  // runs touching an edge may be cut-off tiles, so they count only when there is nothing else
  const inner = runs.filter(([a, b]) => a > 0 && b < isJoint.length);
  const pool = inner.length ? inner : runs;
  const longest = Math.max(...pool.map(([a, b]) => b - a));
  const mid = isJoint.length / 2;
  return pool.filter(([a, b]) => b - a >= longest * 0.7).sort((p, q) => Math.abs((p[0] + p[1]) / 2 - mid) - Math.abs((q[0] + q[1]) / 2 - mid))[0];
}

/** One whole tile found in a laid picture by its grout lines, as a box in the picture's pixels, or null when no
 *  clear joints show. Rows of joints are found first, then the joints within the middle row, so a staggered (brick)
 *  layout still gives a whole tile. */
export function findTile(img: Src, box: [number, number, number, number], tw: number, th: number): [number, number, number, number] | null {
  const [x0, y0, x1, y1] = box, W = x1 - x0, H = y1 - y0;
  const k = Math.min(1, 320 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  let px: Uint8ClampedArray;
  try {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, x0, y0, W, H, 0, 0, w, h);
    px = x.getImageData(0, 0, w, h).data;
  } catch { return null; }
  const L = (i: number, j: number) => { const o = (j * w + i) * 4; return px[o] * 0.299 + px[o + 1] * 0.587 + px[o + 2] * 0.114; };
  const rows = Array.from({ length: h }, (_, j) => { let s = 0; for (let i = 0; i < w; i++) s += L(i, j); return s / w; });
  const band = middleRun(joints(rows));
  if (!band || band[1] - band[0] < h * 0.06) return null;
  const cols = Array.from({ length: w }, (_, i) => { let s = 0; for (let j = band[0]; j < band[1]; j++) s += L(i, j); return s / (band[1] - band[0]); });
  const span = middleRun(joints(cols));
  if (!span || span[1] - span[0] < w * 0.06) return null;
  // the whole picture with no joints at all is not a find
  if (band[1] - band[0] > h * 0.97 && span[1] - span[0] > w * 0.97) return null;
  const bw = span[1] - span[0], bh = band[1] - band[0], t = tw / th;
  // it must have the tile's proportions, one way round or the other
  if (Math.min(off(bw / bh, t), off(bw / bh, 1 / t)) > 0.3) return null;
  const pad = 1;
  return [x0 + (span[0] + pad) / k, y0 + (band[0] + pad) / k, x0 + (span[1] - pad) / k, y0 + (band[1] - pad) / k];
}

/** One tile drawn from the picture, upright as listed (tw wide, th tall), at most `max` pixels on its long side.
 *  From a laid sample (or a "close-up" that is really several tiles) it is a whole tile found by its grout lines,
 *  else the middle cell of the stated count, inset a little to leave the grout out. */
export function tileCanvas(img: Src, tw: number, th: number, tiles?: [number, number] | null, max = 1024): HTMLCanvasElement {
  const [x0, y0, x1, y1] = trimBox(img);
  const W = x1 - x0, H = y1 - y0;
  const g = gridOf(W, H, tw, th, tiles);
  const several = (tiles && tiles[0] * tiles[1] > 1) || Math.min(off(W / H, tw / th), off(W / H, th / tw)) > 0.25;
  const found = several ? findTile(img, [x0, y0, x1, y1], tw, th) : null;
  let sx: number, sy: number, sw: number, sh: number, rotate: boolean;
  if (found) {
    [sx, sy] = found; sw = found[2] - found[0]; sh = found[3] - found[1];
    rotate = off(tw / th, 1) > 0.08 && off(sw / sh, th / tw) < off(sw / sh, tw / th);
  } else {
    const [a, d] = g.tiles; rotate = g.rotate;
    const cw = W / a, ch = H / d, inset = a * d > 1 ? 0.03 : 0;
    sx = x0 + Math.floor(a / 2) * cw + cw * inset; sy = y0 + Math.floor(d / 2) * ch + ch * inset;
    sw = cw * (1 - 2 * inset); sh = ch * (1 - 2 * inset);
  }
  // crop the cell from its middle to the tile's proportions, as they lie in the picture
  const want = rotate ? th / tw : tw / th;
  if (sw / sh > want) { const n = sh * want; sx += (sw - n) / 2; sw = n; } else { const n = sw / want; sy += (sh - n) / 2; sh = n; }
  const long = Math.min(max, Math.max(sw, sh));
  const k = long / Math.max(sw, sh);
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round((rotate ? sh : sw) * k)); c.height = Math.max(2, Math.round((rotate ? sw : sh) * k));
  const x = c.getContext("2d")!;
  if (rotate) { x.translate(c.width, 0); x.rotate(Math.PI / 2); }
  x.drawImage(img, sx, sy, sw, sh, 0, 0, rotate ? c.height : c.width, rotate ? c.width : c.height);
  return c;
}

/** A laid sample ready to repeat across a surface: turned upright when its tiles lie the other way, with its tile
 *  count to match. A picture that is really one sheet comes back as a single fitted tile. */
export function sampleCanvas(img: Src, tw: number, th: number, tiles: [number, number]): { canvas: HTMLCanvasElement; tiles: [number, number] } {
  const [x0, y0, x1, y1] = trimBox(img);
  const W = x1 - x0, H = y1 - y0;
  const g = gridOf(W, H, tw, th, tiles);
  if (g.tiles[0] * g.tiles[1] === 1) return { canvas: tileCanvas(img, tw, th, null), tiles: [1, 1] };
  const k = Math.min(1, 1536 / Math.max(W, H));
  const c = document.createElement("canvas");
  c.width = Math.round((g.rotate ? H : W) * k); c.height = Math.round((g.rotate ? W : H) * k);
  const x = c.getContext("2d")!;
  if (g.rotate) { x.translate(c.width, 0); x.rotate(Math.PI / 2); }
  x.drawImage(img, x0, y0, W, H, 0, 0, g.rotate ? c.height : c.width, g.rotate ? c.width : c.height);
  return { canvas: c, tiles: g.rotate ? [g.tiles[1], g.tiles[0]] : g.tiles };
}
