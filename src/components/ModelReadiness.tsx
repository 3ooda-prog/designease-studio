import { createClient } from "@/lib/supabase/server";
import { elevationSides, type Block, type ElevationRead } from "@/lib/cleanPlan";

// What the 3D is built from, part by part, and the sheet that would settle each part still missing or only traced.
// The final visual for keys needs every part ready; until then the model is a draft.

type Part = { name: string; state: "ready" | "traced" | "missing"; detail: string; need?: string };
type Site = {
  plot?: number[][]; floors?: Block[][]; planPlot?: { points?: number[][] }; survey?: { points?: number[][] };
  levels?: { bases: number[]; heights: number[] }; openings?: unknown[]; balconies?: unknown[];
  elevations?: Record<string, ElevationRead[]>; landscape?: Record<string, unknown>; facadeFrom?: string;
};

const SIDE_NAME: Record<string, string> = { top: "top", bottom: "bottom", left: "left", right: "right" };

export default async function ModelReadiness({ projectId, site, plan }: { projectId: string; site: Site; plan: Record<string, { name?: string; rooms?: { type?: string }[] }> }) {
  const supabase = await createClient();
  const { data: rows } = await supabase.from("project_layers").select("layer, status, source, note").eq("project_id", projectId);
  const layer = (k: string) => (rows ?? []).find((r) => r.layer === k) as { status: string; source: string | null; note: string | null } | undefined;
  const parts: Part[] = [];
  const st = (s?: string): Part["state"] => (s === "confirmed" ? "ready" : s === "traced" ? "traced" : "missing");

  // plot outline and where it sits
  const plot = layer("plot");
  parts.push({
    name: "Plot outline", state: site.survey?.points?.length || plot?.status === "confirmed" ? (plot?.status === "confirmed" ? "ready" : "traced") : "missing",
    detail: site.survey?.points?.length ? `From the survey, ${site.survey.points.length} corners.` : plot?.note ?? "No survey read.",
    need: site.survey?.points?.length ? undefined : "Cadastral plan or survey certificate",
  });
  const placedOnPlan = !!site.planPlot?.points?.length;
  parts.push({
    name: "Building on the plot", state: plot?.status === "confirmed" ? "ready" : placedOnPlan ? "traced" : "missing",
    detail: plot?.status === "confirmed" ? "Confirmed." : placedOnPlan ? "Boundary traced from the ground floor plan." : plot?.status === "estimated" ? "Placed by fitting the outline round the ground floor: which way round is a guess." : "Not placed yet.",
    need: placedOnPlan || plot?.status === "confirmed" ? undefined : "Ground floor or site plan that draws the plot boundary (read it again if it's uploaded)",
  });

  // storeys, the roof's stair room and heights
  const storeys = Object.values(plan ?? {});
  const hasRoof = storeys.some((s) => /roof/i.test(s.name ?? ""));
  parts.push({
    name: "Storeys", state: !storeys.length ? "missing" : st(layer("floors")?.status),
    detail: storeys.length ? `${storeys.map((s) => s.name).join(", ")}.` : "No floor plan read.",
    need: !storeys.length ? "A floor plan for every storey" : !hasRoof ? "Roof plan, if the roof has a stair room" : undefined,
  });
  const lv = layer("levels");
  parts.push({
    name: "Heights", state: lv ? st(lv.status) : "missing",
    detail: site.levels?.bases?.length ? `Floors at ${site.levels.bases.map((b) => `+${b.toFixed(2)}`).join(", ")}; clear heights ${site.levels.heights.join(", ")} m.` : "Typical heights.",
    need: lv ? undefined : "Sections (A-A, B-B) that print the floor levels",
  });

  // windows and doors, side by side
  const elevs = Object.values(site.elevations ?? {}).flat();
  const sides = elevationSides(site.floors ?? [], elevs).filter(Boolean) as string[];
  const missingSides = ["bottom", "top", "left", "right"].filter((s) => !sides.includes(s));
  const op = layer("openings");
  parts.push({
    name: "Windows and doors", state: site.facadeFrom === "hand" ? "ready" : !site.openings?.length ? "missing" : missingSides.length ? "traced" : st(op?.status === "confirmed" ? "confirmed" : "traced"),
    detail: `${site.openings?.length ?? 0} on the outside.${sides.length ? ` Elevations read for the ${[...new Set(sides)].map((s) => SIDE_NAME[s]).join(", ")} side${sides.length > 1 ? "s" : ""}.` : " No elevation read yet."}`,
    need: missingSides.length ? `Elevation${missingSides.length > 1 ? "s" : ""} of the ${missingSides.join(", ")} side${missingSides.length > 1 ? "s" : ""} as the plans are drawn` : undefined,
  });
  const garage = (site.floors?.[0] ?? []).some((b) => b.top === "garage" || b.bottom === "garage" || b.left === "garage" || b.right === "garage");
  const hasGarageRoom = storeys[0]?.rooms?.some((r) => r.type === "garage");
  if (hasGarageRoom) parts.push({ name: "Garage door", state: garage ? (plot?.status === "estimated" ? "traced" : "ready") : "missing", detail: garage ? (plot?.status === "estimated" ? "Set from the plan; turns to face the road once the plot is placed." : "Facing the road.") : "Not found." });
  parts.push({ name: "Balconies", state: site.balconies?.length ? "traced" : storeys.length ? "ready" : "missing", detail: site.balconies?.length ? `${site.balconies.length} from the plans.` : "None drawn on the plans." });
  const ls = layer("landscape");
  parts.push({ name: "Garden and landscape", state: ls ? st(ls.status === "estimated" ? "traced" : ls.status) : site.landscape && Object.keys(site.landscape).length ? "traced" : "missing", detail: ls?.note ?? "Pool and terraces from the ground floor plan; trees and lights are placed in Zoning.", need: ls ? undefined : "Landscape or site plan, if there is one" });

  const ready = parts.filter((p) => p.state === "ready").length;
  const dot = (s: Part["state"]) => ({ ready: "var(--ok)", traced: "var(--wait)", missing: "var(--leather)" })[s];
  return (
    <div className="ppanel" style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: 22, marginBottom: 6 }}>3D readiness</h3>
      <p style={{ color: "var(--ink-2)", fontSize: 14, marginBottom: 12 }}>
        {ready === parts.length ? "Every part of the model is settled: ready for the final visual." : `${ready} of ${parts.length} parts settled. The 3D is a draft until the rest are in; each line says which sheet would settle it.`}
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8, fontSize: 13.5 }}>
        {parts.map((p) => (
          <li key={p.name} style={{ display: "grid", gridTemplateColumns: "12px minmax(120px, 180px) 1fr", gap: 10, alignItems: "baseline" }}>
            <span aria-hidden style={{ width: 9, height: 9, borderRadius: 5, background: dot(p.state), display: "inline-block" }} />
            <b style={{ fontWeight: 500 }}>{p.name} <small style={{ color: "var(--ink-3)", fontWeight: 400 }}>{p.state === "ready" ? "ready" : p.state === "traced" ? "traced" : "missing"}</small></b>
            <span style={{ color: "var(--ink-2)" }}>{p.detail}{p.need && <><br /><span style={{ color: "var(--ink)" }}>Needs: {p.need}</span></>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
