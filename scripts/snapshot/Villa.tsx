// The villa view for the snapshot: the prototype's project markup and engine (build stages in 3D, phases and
// documents, finishes room by room), mounted as the project page does, with saving answered on the page itself.
import { useEffect, useMemo, useRef } from "react";
import { projectMarkup } from "@/engine/projectMarkup";

type Props = { engine: Record<string, unknown>; markup: { name: string; statusHTML: string; floorsHTML: string } };

export default function Villa({ engine, markup }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ({ __html: projectMarkup(markup) }), [markup]);
  useEffect(() => {
    let mounted: { destroy(): void } | null = null, cancelled = false;
    const hooks = { saveChoice: () => {}, saveWaste: () => {}, requestQuote: async () => true, claude: null };
    // catalogue surface photos become the tile faces in the plan; a "url#HEX" face is another colour's photo, recoloured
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
    return () => { cancelled = true; mounted?.destroy(); };
  }, [engine]);
  // the engine wires the documents drawer to a Documents button, which the project page keeps in its top bar
  return (
    <div id="v-project">
      <div className="wrap snap-docs"><button type="button" className="btn sm" id="docsBtn">Documents</button></div>
      <div ref={host} dangerouslySetInnerHTML={html} />
    </div>
  );
}
