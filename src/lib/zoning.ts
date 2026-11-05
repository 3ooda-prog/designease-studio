// Zoning rules a plot is drawn against in the discovery meeting: how much of it may be built on, how many floors and
// how high, and how far from the boundaries. Rules are kept per country, so launching somewhere new is a matter of
// adding its classes here. Figures are indicative: the planning authority's map for the plot has the final word, and
// the zoning page says so.

export type ZoneRule = {
  code: string;
  name: string;
  uses: string;
  totalPct: number; // building percentage: all floors' area against the plot's, in %
  floorPct: number; // the most any one floor may cover, in %
  floors: number;
  height: number; // metres
  minPlot?: number; // m²
  setbacks: { front: number; side: number; rear: number }; // metres; 0 builds on the boundary
  greenPct?: number; // share of the plot kept for planting, paving and paths
  notes?: string[];
};

export type Country = { code: string; name: string; authority: string; source: string; zones: ZoneRule[] };

export const COUNTRIES: Country[] = [
  {
    code: "BH", name: "Bahrain", authority: "Urban Planning and Development Authority (UPDA)",
    source: "Decree 93 of 2023 and the Benayat building permit guide, as summarised for guidance",
    zones: [
      { code: "RA", name: "Private residential A", uses: "Detached villas, no flats", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 300, setbacks: { front: 3, side: 2, rear: 2 },
        notes: ["The front setback drops to 2 m on a road 20 m wide or more."] },
      { code: "RB", name: "Private residential B", uses: "Detached or connected houses", totalPct: 180, floorPct: 60, floors: 3, height: 15, minPlot: 300, setbacks: { front: 3, side: 2, rear: 2 } },
      { code: "RHA", name: "Connected residential A", uses: "Semi-detached, connected or terraced houses", totalPct: 210, floorPct: 70, floors: 3, height: 15, minPlot: 160, setbacks: { front: 3, side: 0, rear: 2 } },
      { code: "RHB", name: "Connected residential B", uses: "Row houses and townhouses", totalPct: 300, floorPct: 100, floors: 3, height: 15, minPlot: 200, setbacks: { front: 0, side: 0, rear: 0 } },
      { code: "RG", name: "Garden residential", uses: "Villas on large plots with gardens", totalPct: 70, floorPct: 60, floors: 2, height: 12, minPlot: 1500, setbacks: { front: 5, side: 3, rear: 3 }, greenPct: 15 },
    ],
  },
];

export const COMMON_NOTES = [
  "Ground-floor services (a store, generator or pump room) up to 5% of the plot and 25 m² may sit on one side boundary, up to 4 m high, outside the building percentage.",
  "A lift in a setback is allowed and not counted in the building percentage.",
];

export const countryOf = (code?: string | null) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

// The zoning code out of what a deed or the designer wrote, e.g. "RA, private residential A" → RA
export function zoneCode(landClass?: string | null) {
  const m = String(landClass ?? "").toUpperCase().match(/\b(RHA|RHB|RA|RB|RG)\b/);
  return m ? m[1] : null;
}

export function ruleFor(landClass?: string | null, country?: string | null): ZoneRule | null {
  const code = zoneCode(landClass);
  return code ? countryOf(country).zones.find((z) => z.code === code) ?? null : null;
}

export const zoneLabel = (z: ZoneRule) => `${z.code}, ${z.name[0].toLowerCase()}${z.name.slice(1)}`;

// What a layout comes to against the rule: footprint and floor areas, and where it goes over.
export type Massing = { w: number; d: number; x: number; y: number; floors: number; h: number; name: string };
export function checkAgainst(rule: ZoneRule | null, plotArea: number, buildings: Massing[]) {
  const footprint = buildings.reduce((s, b) => s + b.w * b.d, 0);
  const gfa = buildings.reduce((s, b) => s + b.w * b.d * Math.max(1, b.floors), 0);
  const issues: string[] = [];
  if (rule && plotArea > 0) {
    const cov = (footprint / plotArea) * 100, tot = (gfa / plotArea) * 100;
    if (cov > rule.floorPct + 0.05) issues.push(`The ground floor covers ${Math.round(cov)}% of the plot; ${rule.code} allows ${rule.floorPct}%.`);
    if (tot > rule.totalPct + 0.05) issues.push(`All floors come to ${Math.round(tot)}% of the plot; ${rule.code} allows ${rule.totalPct}%.`);
    for (const b of buildings) {
      if (b.floors > rule.floors) issues.push(`${b.name} has ${b.floors} floors; ${rule.code} allows ${rule.floors}.`);
      if (b.h * Math.max(1, b.floors) > rule.height + 0.01) issues.push(`${b.name} stands ${Math.round(b.h * b.floors * 10) / 10} m; ${rule.code} allows ${rule.height} m.`);
    }
    if (rule.minPlot && plotArea < rule.minPlot) issues.push(`The plot is ${Math.round(plotArea)} m², under the ${rule.minPlot} m² ${rule.code} asks for a new plot.`);
  }
  return { footprint, gfa, coverPct: plotArea ? (footprint / plotArea) * 100 : 0, totalPct: plotArea ? (gfa / plotArea) * 100 : 0, issues };
}
