import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type Phase = { n: string; d: string };
export type Project = {
  id: string; slug: string; code: string | null; name: string; place: string | null; land_class: string | null;
  phase: number; stage_now: number; is_sample: boolean; model_mode: string; plot_area: number | null;
  clients: { name: string } | null; site: Record<string, unknown> | null;
};
export type Need = { id: string; title: string; detail: string | null; waiting: boolean };

export async function loadStudio() {
  await connection(); // the greeting and date depend on the time of the request
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: profile }, { data: cfg }, { data: projects }, { data: needs }] = await Promise.all([
    supabase.from("profiles").select("full_name, role, studio_id, studios(name, join_code)").eq("id", user!.id).maybeSingle(),
    supabase.from("app_config").select("key, value"),
    supabase.from("projects").select("id, slug, code, name, place, land_class, phase, stage_now, is_sample, model_mode, plot_area, site, clients(name)").order("created_at"),
    supabase.from("needs").select("id, title, detail, waiting").eq("done", false).order("created_at"),
  ]);
  const config = Object.fromEntries((cfg ?? []).map((r) => [r.key, r.value]));
  const linked = profile?.studios as unknown as { name: string; join_code: string } | null;
  const studio = linked?.name ?? "DesignEase";
  return {
    user, profile, studio, studioLinked: !!linked, joinCode: linked?.join_code ?? null,
    phases: (config.phases ?? []) as Phase[],
    stages: (config.stages ?? []) as { name: string }[],
    docNeeds: (config.needs ?? []) as { p: number; id: string; t: string; why: string; req?: number; layer?: string }[],
    projects: (projects ?? []) as unknown as Project[],
    needs: (needs ?? []) as Need[],
  };
}
