// The Hamala sample villa (a dummy project, not client work), drawn on the public landing page.
// Copied from projects.site for slug "hamala" so signed-out visitors need no database access.
export const SAMPLE_SITE = {
  plot: [[0, 0], [32, 0], [32, 26], [0, 26]],
  edges: [{ gaps: [[0.2, 0.38], [0.45, 0.5]], kind: "road" }, { kind: "neighbour" }, { kind: "neighbour" }, { kind: "neighbour" }],
  floors: [[{ r: [5, 27, 6, 18] }], [{ r: [9, 23, 6, 15] }]],
  levels: { slab: 0.3, bases: [0.45, 4.45], heights: [3.7, 3.4] },
  openings: [
    { c: 6, f: 0, t: "glassdoor", y: [0, 3], at: [7, 12], side: "top" },
    { c: 6, f: 0, t: "door", y: [0, 2.9], at: [14, 15.6], side: "top" },
    { c: 6, f: 0, y: [0.3, 3.2], at: [17, 25], side: "top" },
    { c: 6, f: 1, y: [0.3, 3], at: [10, 22], side: "top" },
    { c: 18, f: 0, t: "glassdoor", y: [0, 3], at: [8, 24], side: "bottom" },
    { c: 15, f: 1, y: [0.3, 3], at: [11, 21], side: "bottom" },
    { c: 5, f: 0, y: [0.8, 2.6], at: [9, 15], side: "left" },
    { c: 27, f: 0, y: [0.8, 2.6], at: [9, 15], side: "right" },
  ],
  balconies: [],
  boundaryH: 2.1,
  landscape: {
    pool: [9, 20.5, 12, 3.2],
    lamps: [[8, 3], [24, 3], [6, 23], [26, 23]],
    palms: [[2.5, 3], [29.5, 3], [2.5, 23], [29.5, 23], [27, 21]],
    trees: [[3, 14], [29, 14]],
    paving: [[7, 25, 18, 24.6]],
  },
};
