import Papa from "papaparse";
import { mapRow, checkColumns } from "../src/lib/ingest.ts";

const csv = `Serial ID,Product Name,Description,Material Type,Finish,Tier,Thickness (mm),Slip Rating,Edge Rating,Price per Unit,Availability,Stock Quantity (SQM),Lead Time (Weeks),MOQ (SQM),Origin,Brand,Country of Origin,Price Unit,Packaging,Color Variant Details,Image Uploads,Certifications,Sustainability Tags,Size Options,Supplier
TIL-027,Maximus Calacatta Gold,Warm white marble look with gold veining.,Porcelain,Polished; Matt,,6; 9; 12; 20,R10,Rectified,,,,,,,RAK Ceramics,UAE,sqm,120x280 9mm: Pallet: 20 pcs / 67.2 sqm,Base (#EEE8DF); Vein (#B08A55),rak-maximus-calacatta-gold-surface.jpg; rak-maximus-calacatta-gold-room-1.jpg,,,162x324; 120x280; 60x120,
TIL-028,Zellige Mosaic Sage,,Ceramic mosaic,Glossy,,8,,,"14.500",,,,,Morocco,Atlas,Morocco,,,Sage (#8CA289),zellige-sage-surface.jpg,,,30x30,Gulf Tiles`;

const p = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: "greedy" });
console.log("columns", checkColumns(p.meta.fields!));
const zip = new Set(["rak-maximus-calacatta-gold-surface.jpg"]);
const matrix = [{ category: "tile" as const, material_type: "Porcelain", origin_country: "UAE", tier: null, typical_bhd: 11, active: false }];
for (const r of p.data) {
  const { mapped, issues } = mapRow(r, zip, matrix);
  console.log(mapped.serial_id, mapped.category, mapped.price, mapped.price_status, mapped.price_source, JSON.stringify(mapped.render), mapped.colour_family, mapped.thickness_mm, mapped.uses, "\n  issues:", issues);
}
matrix[0].active = true;
const { mapped } = mapRow(p.data[0], zip, matrix);
console.log("with matrix on:", mapped.price, mapped.price_status, mapped.price_source);

