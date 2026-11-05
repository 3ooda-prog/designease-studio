import { Suspense } from "react";
import Link from "next/link";
import Loader from "@/components/Loader";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import TopBar from "@/components/TopBar";
import { createClient } from "@/lib/supabase/server";
import type { ZoningBlock } from "@/app/api/projects/[id]/zoning/route";
import ZoningView from "./ZoningView";

// Zoning in the discovery meeting: blocks on the plot (or the unit), checked against the plot's zoning class, in plan
// and in 3D. It sits between the mood board and the designer's first 2Ds, and can become the project's starting plan.
export default function Page({ params }: PageProps<"/projects/[slug]/zoning">) {
  return <Suspense fallback={<Loader label="Opening the zoning" />}><Zoning params={params} /></Suspense>;
}

type Site = { plot?: number[][]; zoning?: { blocks: ZoningBlock[]; road: string }; country?: string; planFrom?: string };
type PlanFloor = { rooms: { r: number[] }[] };

async function Zoning({ params }: { params: PageProps<"/projects/[slug]/zoning">["params"] }) {
  const { slug } = await params;
  await connection(); // signed-in data, read per request
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: project } = await supabase.from("projects").select("id, slug, name, scope, building_type, unit, parcel, land_class, plot_area, site, plan, clients(name)").eq("slug", slug).maybeSingle();
  if (!project) notFound();
  const [{ data: profile }, { data: zoneLayer }, { data: deeds }] = await Promise.all([
    supabase.from("profiles").select("role, studios(name)").eq("id", user!.id).maybeSingle(),
    supabase.from("project_layers").select("status, source, note").eq("project_id", project.id).eq("layer", "zone").maybeSingle(),
    supabase.from("documents").select("id, title, registry, extracted->>doc_type").eq("project_id", project.id).not("storage_path", "is", null).order("created_at", { ascending: false }),
  ]);
  // the latest title deed with a file, and its land registry check (for the studio only)
  const deedRow = (deeds ?? []).find((d) => (d as { doc_type?: string }).doc_type === "deed");
  const reg = deedRow?.registry as { ok?: boolean; checkedAt?: string; deedNo?: string; parcel?: string; area?: number; allMatch?: boolean; matches?: Record<string, boolean>; error?: string } | null;
  const deed = deedRow && profile?.role !== "client" ? { id: deedRow.id as string, title: (deedRow.title as string) || "Title deed", check: reg ? { ok: !!reg.ok, at: reg.checkedAt ?? null, deedNo: reg.deedNo ?? null, parcel: reg.parcel ?? null, area: reg.area ?? null, allMatch: !!reg.allMatch, matches: reg.matches ?? {}, error: reg.error ?? null } : null } : null;
  const studio = (profile?.studios as unknown as { name: string } | null)?.name ?? "DesignEase";
  const site = (project.site ?? {}) as Site;
  const interior = project.scope === "interior";
  const plan = (project.plan ?? {}) as Record<string, PlanFloor>;
  const rooms = Object.values(plan).flatMap((f) => f.rooms ?? []);

  // the frame the blocks sit in: the unit's outline for interiors, else the plot as traced, else a plot sized from its area
  let frame: { x: number; y: number; w: number; d: number; poly: number[][] | null; area: number; from: string };
  if (interior && rooms.length) {
    const xs = rooms.flatMap((r) => [r.r[0], r.r[1]]), ys = rooms.flatMap((r) => [r.r[2], r.r[3]]);
    const [x, y] = [Math.min(...xs), Math.min(...ys)], w = Math.max(...xs) - x, d = Math.max(...ys) - y;
    frame = { x, y, w, d, poly: null, area: w * d, from: "the unit's walls" };
  } else if (!interior && Array.isArray(site.plot) && site.plot.length > 2) {
    const xs = site.plot.map((p) => p[0]), ys = site.plot.map((p) => p[1]);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const shoelace = Math.abs(site.plot.reduce((s, p, i) => { const q = site.plot![(i + 1) % site.plot!.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    frame = { x, y, w: Math.max(...xs) - x, d: Math.max(...ys) - y, poly: site.plot, area: project.plot_area || shoelace, from: "the traced plot" };
  } else {
    const area = project.plot_area || (interior ? 30 : 400), w = Math.round(Math.sqrt(area * (interior ? 2 : 1.3)) * 10) / 10;
    frame = { x: 0, y: 0, w, d: Math.round((area / w) * 10) / 10, poly: null, area, from: project.plot_area ? `the ${Math.round(area)} m² ${interior ? "floor" : "plot"} area` : "a typical size, until the deed is read" };
  }

  return (
    <div id="v-zoning">
      <TopBar studio={studio} email={user?.email}>
        <Link href={`/projects/${project.slug}`} className="linkb">Back to project</Link>
        <span>{project.name}{project.unit ? `, unit ${project.unit}` : ""}{project.parcel ? `, parcel ${project.parcel}` : ""}</span>
        <Link href={`/projects/${project.slug}/mood`} className="btn sm ghostb">Mood board</Link>
      </TopBar>
      <ZoningView projectId={project.id} slug={project.slug} name={project.name} interior={interior} buildingType={project.building_type} frame={frame}
        landClass={project.land_class} deedZone={zoneLayer && zoneLayer.source !== "Studio" ? zoneLayer.note : null} parcel={project.parcel} deed={deed}
        lockedBy={zoneLayer?.status === "confirmed" && zoneLayer.source !== "Studio" ? zoneLayer.source ?? "the title deed" : null} country={site.country ?? "BH"}
        saved={site.zoning ?? null} hasPlan={rooms.length > 0} planFrom={site.planFrom ?? null} editable={profile?.role !== "client"} />
    </div>
  );
}
