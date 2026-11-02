"use client";

import { useState, type ReactNode } from "react";
import AreaView from "@/components/AreaView";
import type { AreaContext } from "@/lib/areaContext";

// Zoom levels of the project view: the block around it (Area) and the property itself (Site, the existing view).
// The site view stays mounted while the area is shown, so its 3D keeps its state.
export default function ViewSwitch({ project, children }: { project: { id: string; name: string; scope: string; mapsUrl: string | null; context: AreaContext | null }; children: ReactNode }) {
  const [view, setView] = useState<"area" | "site">("site");
  return (
    <div className="views" data-view={view}>
      <div className="viewbar">
        <div className="wrap">
          <div className="seg" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "area"} onClick={() => setView("area")}>Area</button>
            <button type="button" aria-pressed={view === "site"} onClick={() => setView("site")}>{project.scope === "interior" ? "Space" : "Site"}</button>
          </div>
          <span>{view === "area" ? "The block around the project, sun and roads for the site analysis" : project.scope === "interior" ? "The space and its finishes" : "The property and its build"}</span>
        </div>
      </div>
      {view === "area" && <AreaView projectId={project.id} name={project.name} scope={project.scope} mapsUrl={project.mapsUrl} initial={project.context} />}
      {children}
    </div>
  );
}
