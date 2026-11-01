// Regroups a catalogue published one row per colour into products with colour variants: Claude reads the
// rows (names, sizes, codes) and each row's swatch photo, then the rows of a group fold into its lead row.
import type Anthropic from "@anthropic-ai/sdk";
import { variantKey, type Variant } from "@/lib/variants";

export type RegroupRow = { id: string; serial_id: string; name: string; description: string | null; material_type: string | null; finish: string[];
  size_options: string[]; images: string[]; color_variants: { name: string; hex: string | null }[] | null; render: { base?: string } | null; variants: Variant[] | null };
export type Plan = { products: { name: string; lead: string; description: string; variants: { serial: string; colour: string; style: string; role: "face" | "sample" | "none"; tiles_across: number; tiles_down: number }[] }[]; notes: string[] };

export const REGROUP_SYSTEM = `These rows were extracted from one tile catalogue, wrongly one row per colour and per decor piece. Regroup them the way tile marketplaces list products:
- One product = one series in one shape/format and body (for example "Glow" ceramic brick 6.5x26, "Creative Concrete Hexagon" 20x23, "Hydro" mosaic 31x31). The product name is the series name plus the shape word when needed, never a colour.
- Each colour is a variant. Decor, structured, rounded corner and similar pieces of the same series, format and colour are variants with that style; plain pieces have style "Plain".
- Keep genuinely different series apart. Rows that already are grouped products stay one product.
For each variant give the row's serial, its colour as named, its style, and the role of its swatch photo: "face" when the photo shows a single tile or piece filling the picture, "sample" when it shows several tiles laid together or a mosaic sheet (then count tiles_across and tiles_down edge to edge as seen), or "none" when the row has no swatch. lead is the serial of the row whose description and specs best represent the product. description: 3 to 5 sentences in your own words for the whole product, without listing colours, ending with the supplier codes of all its variants when they were given.`;

const str = { type: "string" } as const, int = { type: "integer" } as const;
const obj = (p: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(p), properties: p });
export const REGROUP_SCHEMA = obj({
  products: { type: "array", items: obj({ name: str, lead: str, description: str, variants: { type: "array", items: obj({ serial: str, colour: str, style: str, role: { type: "string", enum: ["face", "sample", "none"] }, tiles_across: int, tiles_down: int }) } }) },
  notes: { type: "array", items: str },
});

const swatchOf = (r: RegroupRow) => r.images.find((u) => /-surface\.jpg$/.test(u)) ?? null;
const codesOf = (r: RegroupRow) => ((r.description ?? "").match(/Supplier codes?:(.*)$/)?.[1] ?? "").split(/[;,]/).map((c) => c.split(":").pop()!.trim().replace(/\.$/, "")).filter(Boolean);

export function regroupContent(rows: RegroupRow[]): Anthropic.Beta.BetaContentBlockParam[] {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [{ type: "text", text: "Rows (serial | name | material | sizes | finish | codes):" }];
  for (const r of rows) {
    const sw = swatchOf(r);
    content.push({ type: "text", text: `${r.serial_id} | ${r.name} | ${r.material_type ?? ""} | ${r.size_options.join(", ")} | ${r.finish.join(", ")} | ${codesOf(r).join(", ")}${sw ? " | swatch below" : " | no swatch"}` });
    if (sw) content.push({ type: "image", source: { type: "url", url: sw } });
  }
  content.push({ type: "text", text: "Group these rows into products." });
  return content;
}

// The lead row of each group becomes the product; the other rows of the group are removed.
export function applyPlan(rows: RegroupRow[], plan: Plan) {
  const bySerial = new Map(rows.map((r) => [r.serial_id, r]));
  const used = new Set<string>(), updates: { id: string; patch: Record<string, unknown> }[] = [], remove: string[] = [];
  for (const g of plan.products) {
    const members = g.variants.filter((v) => bySerial.has(v.serial) && !used.has(v.serial));
    if (!members.length) continue;
    members.forEach((v) => used.add(v.serial));
    const lead = members.some((m) => m.serial === g.lead) ? g.lead : members[0].serial;
    const keys = new Set<string>();
    const variants: Variant[] = members.map((v) => {
      const r = bySerial.get(v.serial)!, sw = swatchOf(r);
      let key = variantKey(v.colour, v.style);
      while (keys.has(key)) key += "-2";
      keys.add(key);
      const hex = r.render?.base ?? r.color_variants?.find((c) => c.hex)?.hex ?? null;
      return {
        key, colour: v.colour, style: v.style || "Plain", hex, hex_source: hex ? "photo" : null, codes: codesOf(r),
        face: sw && v.role === "face" ? sw : null, sample: sw && v.role === "sample" ? sw : null,
        sample_tiles: sw && v.role === "sample" && v.tiles_across > 0 && v.tiles_down > 0 ? [v.tiles_across, v.tiles_down] : null,
        rooms: r.images.filter((u) => u !== sw),
      };
    });
    const all = members.map((m) => bySerial.get(m.serial)!), L = bySerial.get(lead)!;
    updates.push({ id: L.id, patch: {
      name: g.name, series: g.name, format: L.size_options[0] ?? null, description: g.description, variants,
      color_variants: [...new Map(variants.map((v) => [v.colour, { name: v.colour, hex: v.hex }])).values()],
      images: [...new Set(all.flatMap((r) => r.images))], size_options: [...new Set(all.flatMap((r) => r.size_options))],
      finish: [...new Set(all.flatMap((r) => r.finish))], render: { ...(L.render ?? {}), base: variants.find((v) => v.hex)?.hex ?? L.render?.base ?? null },
      updated_at: new Date().toISOString(),
    } });
    all.filter((r) => r.serial_id !== lead).forEach((r) => remove.push(r.id));
  }
  return { updates, remove, untouched: rows.filter((r) => !used.has(r.serial_id)).map((r) => r.serial_id) };
}
