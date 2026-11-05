import { Suspense } from "react";
import Link from "next/link";
import Loader from "@/components/Loader";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import TopBar from "@/components/TopBar";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_FIELDS } from "@/lib/products";
import { MOOD_MATERIAL_WORDS, moodMaterialPattern } from "@/lib/moodMaterials";
import type { MarketProduct } from "@/components/ProductView";
import MoodView from "./MoodView";

export default function Page({ params }: PageProps<"/projects/[slug]/mood">) {
  return <Suspense fallback={<Loader label="Opening the mood board" />}><Mood params={params} /></Suspense>;
}

async function Mood({ params }: { params: PageProps<"/projects/[slug]/mood">["params"] }) {
  const { slug } = await params;
  await connection(); // signed-in data, read per request
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: project } = await supabase.from("projects").select("id, slug, name, phase, scope, clients(name)").eq("slug", slug).maybeSingle();
  if (!project) notFound();
  // a large marketplace: a varied starter set for colour matches, plus the products named for each board material
  const [{ data: boards }, { data: cfg }, { data: starter }, { data: profile }, ...byMaterial] = await Promise.all([
    supabase.from("moodboards").select("version, data").eq("project_id", project.id).order("version"),
    supabase.from("app_config").select("value").eq("key", "phases").maybeSingle(),
    supabase.rpc("starter_products", { lim: 150 }).select(PRODUCT_FIELDS),
    supabase.from("profiles").select("studios(name)").eq("id", user!.id).maybeSingle(),
    ...Object.keys(MOOD_MATERIAL_WORDS).map((id) => {
      const re = `"${moodMaterialPattern(id)}"`;
      return supabase.from("products").select(PRODUCT_FIELDS).eq("is_published", true).neq("category", "paint").or(`name.imatch.${re},material_type.imatch.${re}`).order("serial_id").limit(24);
    }),
  ]);
  const products = [...new Map([...byMaterial.flatMap((r) => (r.data ?? []) as unknown[]), ...((starter ?? []) as unknown[])].map((p) => [(p as { id: string }).id, p])).values()];
  const studio = (profile?.studios as unknown as { name: string } | null)?.name ?? "DesignEase";
  const client = (project.clients as unknown as { name: string } | null)?.name ?? "";
  return (
    <div id="v-mood">
      <TopBar studio={studio} email={user?.email}>
        <Link href={`/projects/${project.slug}`} className="linkb">Back to project</Link>
        <span>{project.name}</span>
        <Link href={`/projects/${project.slug}/zoning`} className="btn sm ghostb">Zoning</Link>
      </TopBar>
      <MoodView projectId={project.id} project={{ name: project.name, client, phase: project.phase, slug: project.slug, interior: project.scope === "interior" }} phases={(cfg?.value ?? []) as { n: string; d: string }[]}
        versions={(boards ?? []).map((b) => b.data)} products={products as unknown as MarketProduct[]} />
    </div>
  );
}
