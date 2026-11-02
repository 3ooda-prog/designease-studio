// Copies pdf.js's decoders (JPEG 2000, JBIG2), colour profiles, CMaps and standard fonts into public/pdfjs,
// where the catalogue reader loads them. Runs after npm install so they always match the installed version.
import { cpSync, mkdirSync } from "node:fs";

for (const dir of ["wasm", "cmaps", "standard_fonts", "iccs"]) {
  mkdirSync(`public/pdfjs/${dir}`, { recursive: true });
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
}
console.log("pdf.js assets copied to public/pdfjs");
