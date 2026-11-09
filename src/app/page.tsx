import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import Loader from "@/components/Loader";
import TopBar from "@/components/TopBar";
import DashHero from "./DashHero";
import NewProjectWizard from "./NewProjectWizard";
import { loadStudio } from "@/lib/data";
import StudioLink from "@/components/StudioLink";
import { createClient } from "@/lib/supabase/server";
import Landing from "./landing/Landing";

function greeting(name: string | null | undefined) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Bahrain" }).format(new Date()));
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name.split(" ")[0]}` : part;
}

export default function Page() {
  return <Suspense fallback={<Loader label="Opening DesignEase" />}><Home /></Suspense>;
}

// Signed-out visitors get the public landing page; signed-in users their studio.
async function Home() {
  await connection(); // who is signed in decides the page
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? <StudioDashboard /> : <Landing />;
}

async function StudioDashboard() {
  const { user, profile, studio, studioLinked, joinCode, phases, stages, projects, needs, docNeeds } = await loadStudio();
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bahrain" }).format(new Date());
  const waiting = needs.filter((n) => n.waiting).length;
  // admins see open landing-page enquiries alongside the studio's own needs
  const enquiries = profile?.role === "admin"
    ? (await (await createClient()).from("enquiries").select("id", { count: "exact", head: true }).eq("handled", false)).count ?? 0
    : 0;
  const phaseName = (p: number) => phases[p]?.n ?? `Phase ${p}`;

  return (
    <div id="v-studio">
      <TopBar studio={studio} email={user?.email}>
        <Link href="/marketplace" className="linkb">Marketplace</Link>
        {profile?.role === "admin" && <Link href="/admin" className="linkb">Admin</Link>}
        <button type="button" className="btn sm" data-new>New project</button>
      </TopBar>
      <NewProjectWizard phases={phases} needs={docNeeds} studioId={(profile as { studio_id?: string } | null)?.studio_id ?? null} />

      <DashHero
        cards={projects.map((p) => ({ id: p.id, slug: p.slug, name: p.name, place: p.place, phase: p.phase, is_sample: p.is_sample, site: p.site }))}
        phaseNames={phases.map((p) => p.n)} stageNames={stages.map((s) => s.name)} kicker={today} title={greeting(profile?.full_name)}
        lead={`${projects.length ? `${projects.length} projects in the studio.` : "No projects yet."}${waiting ? ` ${waiting} item${waiting > 1 ? "s" : ""} waiting on an inspection or payment.` : ""}`} />

      <section className="studio-body">
        <div className="wrap">
          {!studioLinked && (profile?.role === "designer" || profile?.role === "admin") && (
            <div className="sb-card slink-card"><StudioLink /></div>
          )}
          <div className="sb-grid">
            <div className="sb-card">
              <h3>Needs you</h3>
              {needs.length || enquiries ? (
                <ul className="needs">
                  {enquiries > 0 && (
                    <li><span className="nd"></span><div><b><Link className="linkb" href="/admin/enquiries">{enquiries} new enquir{enquiries > 1 ? "ies" : "y"}</Link></b><small>From the landing page, waiting for a reply.</small></div></li>
                  )}
                  {needs.map((n) => (
                    <li key={n.id}><span className={`nd${n.waiting ? " wait" : ""}`}></span><div><b>{n.title}</b><small>{n.detail}</small></div></li>
                  ))}
                </ul>
              ) : <p className="dmeta">Nothing waiting on you.</p>}
            </div>
            <div className="sb-card wide">
              <div className="sb-h"><h3>All projects</h3><button type="button" className="linkb" data-new>Add a project</button></div>
              {joinCode && <p className="slink-code">Studio invite code <b>{joinCode}</b>. Share it with a colleague so they can join {studio} from their dashboard.</p>}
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
                <p className="dmeta">{studioLinked ? "No projects yet. Add your first one." : "Link your studio above to start adding projects."}</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
