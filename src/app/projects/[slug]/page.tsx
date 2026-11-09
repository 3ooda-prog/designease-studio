import { Suspense } from "react";
import Link from "next/link";
import Loader from "@/components/Loader";
import { notFound } from "next/navigation";
import TopBar from "@/components/TopBar";
import { loadProject } from "@/lib/project";
import ProjectView from "./ProjectView";
import LiteView from "./LiteView";
import DocumentsDrop from "@/components/DocumentsDrop";
import ModelReadiness from "@/components/ModelReadiness";
import AddDocumentsButton from "@/components/AddDocumentsButton";
import DeleteProjectButton from "@/components/DeleteProjectButton";
import ViewSwitch from "@/components/ViewSwitch";
import InteriorView from "@/components/InteriorView";

export default function Page({ params }: PageProps<"/projects/[slug]">) {
  return <Suspense fallback={<Loader label="Opening the project" />}><Project params={params} /></Suspense>;
}

async function Project({ params }: { params: PageProps<"/projects/[slug]">["params"] }) {
  const { slug } = await params;
  const data = await loadProject(slug);
  if (!data) notFound();
  const { project: p } = data;
  const header = [p.name, p.unit && `unit ${p.unit}`, p.parcel && `parcel ${p.parcel}`, p.land_class && !/^(from the benayat file|zoning to confirm)/i.test(p.land_class) && `zone ${p.land_class.split(",")[0]}`, p.plot_area && `${Math.round(p.plot_area)} m²`].filter(Boolean).join(", ");

  return (
    <div id={data.hasPlan ? "v-project" : "v-lite"}>
      <TopBar studio={data.studio} email={data.user?.email}>
        <Link href="/" className="linkb">All projects</Link>
        <span>{header}</span>
        {p.code && <span className="idchip">Project {p.code}</span>}
        <Link href={`/projects/${p.slug}/mood`} className="btn sm ghostb">Mood board</Link>
        <Link href={`/projects/${p.slug}/zoning`} className="btn sm ghostb">Zoning</Link>
        <AddDocumentsButton />
        {data.hasPlan && <button type="button" className="btn sm" id="docsBtn">Documents</button>}
      </TopBar>
      <ViewSwitch project={{ id: p.id, name: p.name, scope: p.scope, mapsUrl: p.maps_url, context: p.context }}>
      {data.hasPlan
        ? <>
            {/* interior projects open on the space itself; the build-stage hero is for buildings */}
            {p.scope === "interior" && <InteriorView name={p.name} plan={data.engine.plan as never} levels={(data.engine.site as { levels?: never }).levels} choices={data.engine.choices} cat={data.engine.cat as unknown[][]}
              projectId={p.id} setup={(data.engine.site as { interior?: never }).interior ?? null} surroundings={(data.engine.site as { surroundings?: never }).surroundings} editable={data.profile?.role !== "client"} />}
            <div className={p.scope === "interior" ? "interior-mode" : undefined}><ProjectView projectId={p.id} engine={data.engine} markup={data.markup} productIds={data.productIds} /></div><div className="wrap" style={{ paddingBottom: 48 }}>{p.scope !== "interior" && <ModelReadiness projectId={p.id} site={data.engine.site as never} plan={(data.engine.plan ?? {}) as never} />}<DocumentsDrop projectId={p.id} phase={p.phase} unread={data.unreadDocs} readable={data.readableDocs} /></div></>
        : <>
          {data.estimatedSpace && <InteriorView name={p.unit ? `${p.name}, ${p.unit}` : p.name} plan={data.estimatedSpace.plan as never} projectId={p.id} editable={data.profile?.role !== "client"}
            estimate={`Estimated from the ${Math.round(data.estimatedSpace.area)} m² floor area: one open space until the floor plan is read. Set the real width and depth under Rooms, or upload the plan.`} />}
          <div className={data.estimatedSpace ? "interior-mode" : undefined}><LiteView projectId={p.id} unread={data.unreadDocs} readable={data.readableDocs}
            project={{ name: p.name, place: p.place, landClass: p.land_class, phase: p.phase, stageNow: p.stage_now, isSample: p.is_sample, mode: p.model_mode, note3d: p.note_3d }}
            site={data.hasSite ? data.engine.site : data.estimatedSite} stages={data.stages} phases={data.phases}
            docs={data.engine.docs} /></div>
        </>}
      </ViewSwitch>
      {data.profile?.role === "admin" && <div className="wrap" style={{ paddingBottom: 48, display: "flex", justifyContent: "flex-end" }}><DeleteProjectButton projectId={p.id} name={p.name} /></div>}
    </div>
  );
}
