// Where a catalogue picture was cut from: its page, the frame in PDF points (top-left origin), the page's size in
// points, and the scale it was cut at. Kept with the catalogue (sources.json beside source.pdf) so a reviewer can
// see the page and move the frame.
export type Source = { page: number; box: [number, number, number, number]; pw: number; ph: number; scale: number };
export type Sources = Record<string, Source>;

// A frame inside a frame, from a crop given as fractions of the outer picture (as the cover check returns them).
export function subSource(s: Source, f: number[]): Source {
  const [l, t, r, d] = f.map((v) => Math.min(1, Math.max(0, v))), w = s.box[2] - s.box[0], h = s.box[3] - s.box[1];
  return { ...s, box: [s.box[0] + l * w, s.box[1] + t * h, s.box[0] + r * w, s.box[1] + d * h] };
}

export const SOURCE_PDF = "source.pdf", SOURCES_JSON = "sources.json";
