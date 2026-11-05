// The mood board's materials matched to marketplace products: a real photo for each swatch on the board, and the
// products a finished board points to. Matching is by name and material words in the catalogue.
export const MOOD_MATERIAL_WORDS: Record<string, RegExp> = {
  marble: /marble|calacatta|carrara|statuario|onyx/i, travertine: /travertin/i, oak: /\boak\b/i, walnut: /walnut/i,
  zellige: /zellige/i, terrazzo: /terrazzo/i, micro: /micro ?cement|microtopping|concrete look/i, limewash: /limewash|lime ?plaster/i,
  brass: /brass/i, linen: /linen/i, rattan: /rattan|cane/i, terracotta: /terracotta|cotto|clay/i,
};
export const MOOD_MATERIAL_NAMES: Record<string, string> = {
  marble: "Carrara marble", travertine: "Travertine", oak: "Light oak", walnut: "Walnut", zellige: "Zellige", terrazzo: "Terrazzo",
  micro: "Microcement", limewash: "Limewash plaster", brass: "Brushed brass", linen: "Linen", rattan: "Rattan cane", terracotta: "Terracotta",
};
export type MoodProduct = { id: string; name: string; material_type: string | null; images: string[]; variants: { face?: string | null; sample?: string | null }[] | null };
export const matchesMaterial = (p: MoodProduct, id: string) => !!MOOD_MATERIAL_WORDS[id]?.test(`${p.name} ${p.material_type ?? ""}`);
// a close-up of the tile itself, never a room scene
export const closeUpOf = (p: MoodProduct) => p.variants?.find((v) => v.face)?.face ?? p.variants?.find((v) => v.sample)?.sample ?? p.images.find((u) => /-(face|sample|surface)\b/i.test(u)) ?? null;
// the same words for the database (Postgres regular expressions: \y is a word boundary)
export const moodMaterialPattern = (id: string) => MOOD_MATERIAL_WORDS[id]?.source.replace(/\\b/g, "\\y");
