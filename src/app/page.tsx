import { Suspense } from "react";
import Link from "next/link";
import TopBar from "@/components/TopBar";
import { loadStudio } from "@/lib/data";

function greeting(name: string | null | undefined) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Bahrain" }).format(new Date()));
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name.split(" ")[0]}` : part;
}

export default function Page() {
  return <Suspense fallback={<div className="wrap"><p className="empty">Loading…</p></div>}><StudioDashboard /></Suspense>;
}

async function StudioDashboard() {
  const { user, profile, studio, phases, projects, needs } = await loadStudio();
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bahrain" }).format(new Date());
  const waiting = needs.filter((n) => n.waiting).length;
  const phaseName = (p: number) => phases[p]?.n ?? `Phase ${p}`;

  return (
    <div id="v-studio">
      <TopBar studio={studio} email={user?.email}>
        {profile?.role === "admin" && <Link href="/admin" className="linkb">Marketplace admin</Link>}
        <Link href="/projects/new" className="btn sm">New project</Link>
      </TopBar>

      <section className="hero dhero" aria-label="Studio projects">
        <div className="sky" data-env="dawn"></div>
        <div className="sky on" data-env="noon"></div>
        <div className="sky" data-env="dusk"></div>
        <div className="sky" data-env="night"></div>
        <div className="scrim"></div>
        <div className="wrap hero-ui">
          <div className="hero-top">
            <div className="stage-title">
              <div className="kicker">{today}</div>
              <h1>{greeting(profile?.full_name)}</h1>
              <p>
                {projects.length ? `${projects.length} projects in the studio.` : "No projects yet."}
                {waiting ? ` ${waiting} item${waiting > 1 ? "s" : ""} waiting on an inspection or payment.` : ""}
              </p>
            </div>
          </div>
          <ol className="carousel" aria-label="Projects">
            {projects.slice(0, 3).map((p) => (
              <li key={p.id}>
                <div className="pcard">
                  <div className="pc-main static">
                    <span className="pc-ph">Phase {p.phase} of 8, {phaseName(p.phase).toLowerCase()}</span>
                    <b>{p.name}</b>
                    <span className="pc-pl">{p.place}{p.is_sample ? ", sample" : ""}</span>
                    <span className="pc-bar"><i style={{ width: `${Math.round((p.phase / 8) * 100)}%` }}></i></span>
                  </div>
                  <Link className="pc-open" href={`/projects/${p.slug}`}>Open project</Link>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="studio-body">
        <div className="wrap">
          <div className="sb-grid">
            <div className="sb-card">
              <h3>Needs you</h3>
              {needs.length ? (
                <ul className="needs">
                  {needs.map((n) => (
                    <li key={n.id}><span className={`nd${n.waiting ? " wait" : ""}`}></span><div><b>{n.title}</b><small>{n.detail}</small></div></li>
                  ))}
                </ul>
              ) : <p className="dmeta">Nothing waiting on you.</p>}
            </div>
            <div className="sb-card wide">
              <div className="sb-h"><h3>All projects</h3><Link href="/projects/new" className="linkb">Add a project</Link></div>
              {projects.length ? (
                <div className="tblwrap">
                  <table className="ptable">
                    <thead><tr><th>Project</th><th>Location</th><th>Land class</th><th>Phase</th><th></th></tr></thead>
                    <tbody>
                      {projects.map((p) => (
                        <tr key={p.id}>
                          <td><b>{p.name}</b><small>{p.clients?.name ?? (p.is_sample ? "Sample project" : "Client to add")}</small></td>
                          <td>{p.place}</td>
                          <td>{p.land_class}</td>
                          <td><span className="phchip">{p.phase}. {phaseName(p.phase)}</span></td>
                          <td className="r"><Link className="linkb" href={`/projects/${p.slug}`}>Open</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="dmeta">Your account isn&apos;t linked to a studio yet. An admin can add you to one.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
