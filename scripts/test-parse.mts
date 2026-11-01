// Sends a sample catalogue page through the same Claude request the parse route makes.
// Run: node scripts/test-parse.mts   (reads ANTHROPIC_API_KEY from .env.local)
import Anthropic from "@anthropic-ai/sdk";
import { SCHEMA, SYSTEM } from "../src/lib/cataloguePrompt.ts";

process.loadEnvFile(".env.local");

const page = `Page 12. Pictures: #31 (300x300px), #32 (520x340px), #33 (300x300px).
Text layer:
MAXIMUS CALACATTA GOLD  Porcelain slab, rectified. Polished / Matt.  162x324 12mm POL RAK-Sanit  code ZXMC1624P12 | 120x280 6mm MAT code ZXMC1228M06 | 120x280 9mm POL code ZXMC1228P09
Water absorption <0.5% (ISO 10545-3). PEI not applicable. Frost resistant. Stain class 5.
Packaging 120x280 9mm: Pallet: 20 pcs / 67.2 sqm / approx. 1,545 kg
MAXIMUS CALACATTA GOLD OUTDOOR 20mm  60x120 R11 Klima code ZXMC0612O20
WALL: Maximus Calacatta Gold 120x280 polished (scene #32)
TRAVERTINE OSSO WHITE DECOR  fluted 3D structure 60x120 9mm MATT code ZTOW0612D09  swatch #33
Made in UAE. RAK Ceramics.`;

const client = new Anthropic();
const message = await client.beta.messages.stream({
  model: "claude-opus-5-5",
  max_tokens: 32000,
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
  output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
  system: SYSTEM,
  messages: [{ role: "user", content: [{ type: "text", text: "Catalogue: RAK Ceramics Maximus 2026. Pages 12-12. (Page images omitted in this test; the pictures are #31 a square marble swatch, #32 a bathroom scene, #33 a fluted swatch.)" }, { type: "text", text: page }, { type: "text", text: "List the products on these pages." }] }],
}).finalMessage();

console.log("stop:", message.stop_reason, "| model:", message.model, "| in/out tokens:", message.usage.input_tokens, message.usage.output_tokens);
const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
console.log(JSON.stringify(JSON.parse(text), null, 1));
