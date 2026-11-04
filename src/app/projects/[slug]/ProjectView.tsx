"use client";

import { useEffect, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { projectMarkup } from "@/engine/projectMarkup";

type Props = {
  projectId: string;
  engine: Record<string, unknown>;
  markup: { name: string; statusHTML: string; floorsHTML: string; planNote?: string };
  productIds: Record<string, string>;
};

// Renders the prototype's project markup once, then hands it to the ported engine, which drives it by id.
export default function ProjectView({ projectId, engine, markup, productIds }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ({ __html: projectMarkup(markup) }), [markup]);

  useEffect(() => {
    const supabase = createClient();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    // choice keys look like "G-living:floor"; the colour picker fires many times a second, so each key is debounced
    const saveChoice = (key: string, value: string | null) => {
      clearTimeout(timers.get(key));
      timers.set(key, setTimeout(async () => {
        const i = key.lastIndexOf(":"), zone_id = key.slice(0, i), surface = key.slice(i + 1);
        if (value == null) {
          await supabase.from("selections").delete().eq("project_id", projectId).eq("zone_id", zone_id).eq("surface", surface);
        } else {
          await supabase.from("selections").upsert({
            project_id: projectId, zone_id, surface, value,
            product_id: productIds[value] ?? null, paint_hex: surface === "paint" ? value : null,
            feat_side: surface === "featSide" ? value : null, source: "hand", source_doc: null, updated_at: new Date().toISOString(),
          }, { onConflict: "project_id,zone_id,surface" });
        }
      }, 400));
    };

    const hooks = {
      saveChoice,
      saveWaste: (w: number) => { supabase.from("projects").update({ waste: w }).eq("id", projectId).then(); },
      requestQuote: async (q: { items: unknown[]; total_bhd: number }) => {
        const { data: { user } } = await supabase.auth.getUser();
        const { error } = await supabase.from("quote_requests").insert({ project_id: projectId, requested_by: user?.id, items: q, estimate_bhd: q.total_bhd });
        return !error;
      },
      claude: null, // the instruction box falls back to its built-in parser until the Claude API is connected
    };

    let mounted: { destroy(): void } | null = null, cancelled = false;
    // catalogue surface photos become the tile faces in the plan, so they load before it builds
    // a "url#HEX" face is another colour's photo, recoloured here to that colour
    const keys = ((engine.cat as unknown[][]) ?? []).flatMap((row) => [row[18], row[19]] as (string | null)[]).filter((u): u is string => !!u);
    const photos = [...new Set(keys.map((k) => k.split("#")[0]))];
    Promise.all([import("@/engine/project.js"), import("@/engine/realism.js").then((m) => m.preloadImages(photos) as Promise<Record<string, HTMLImageElement>>), import("@/lib/variants")]).then(([{ mountProject }, loaded, { tintImage }]) => {
      const images: Record<string, CanvasImageSource> = { ...loaded };
      keys.filter((k) => k.includes("#")).forEach((k) => {
        const [url, hex] = k.split("#"), img = loaded[url];
        if (img) { try { images[k] = tintImage(img, `#${hex}`); } catch { images[k] = img; } }
      });
      if (!cancelled && host.current) mounted = mountProject({ ...engine, images }, hooks);
    });
    return () => { cancelled = true; mounted?.destroy(); timers.forEach(clearTimeout); };
  }, [engine, projectId, productIds]);

  return <div ref={host} dangerouslySetInnerHTML={html} />;
}
