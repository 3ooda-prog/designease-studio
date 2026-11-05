"use client";

import { useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";

type M = { id: string; category: string; material_type: string; origin_country: string; tier: string | null; price_unit: string;
  low_bhd: number | null; typical_bhd: number | null; high_bhd: number | null; active: boolean; notes: string | null };

export default function PricingPage() {
  const supabase = createClient();
  const [err, setErr] = useState("");

  const [rows, load, setRows] = useLoad(async () => {
    const { data } = await supabase.from("price_matrix").select("*").order("material_type").order("origin_country");
    return (data ?? []) as M[];
  });

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr("");
    const form = e.currentTarget, f = new FormData(form);
    const n = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const { error } = await supabase.from("price_matrix").insert({
      category: f.get("category"), material_type: String(f.get("material_type")).trim(), origin_country: String(f.get("origin_country")).trim(),
      tier: String(f.get("tier") ?? "").trim() || null, price_unit: f.get("price_unit"), low_bhd: n("low"), typical_bhd: n("typical"), high_bhd: n("high"),
      notes: String(f.get("notes") ?? "").trim() || null, active: false,
    });
    if (error) { setErr(error.code === "23505" ? "That material, origin and tier already has a row." : error.message); return; }
    form.reset(); load();
  }

  async function toggle(m: M) {
    setRows((r) => r!.map((x) => (x.id === m.id ? { ...x, active: !m.active } : x)));
    await supabase.from("price_matrix").update({ active: !m.active }).eq("id", m.id);
  }

  return (
    <>
      <div className="adm-h"><div><h2>Price matrix by origin</h2>
        <p>Estimated price bands by material and country of origin, for example Indian porcelain below Spanish and Italian. When a catalogue row has no price, an active matching row fills it in as Estimated. Rows start switched off.</p></div></div>
      <div className="note">This is groundwork. No row is applied until you switch it on, and supplier-confirmed prices always override it.</div>
      {err && <p className="auth-msg err" role="alert">{err}</p>}
      <div className="adm-grid">
        <form className="sb-card" onSubmit={add}>
          <h3>Add a band</h3>
          <div className="adm-form">
            <label className="fld"><span>Category</span><select name="category" defaultValue="tile">{["tile", "stone", "timber", "cladding", "paint", "sanitary", "other"].map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="fld"><span>Material type</span><input name="material_type" required placeholder="e.g. Porcelain" /></label>
            <label className="fld"><span>Country of origin</span><input name="origin_country" required placeholder="e.g. India" /></label>
            <label className="fld"><span>Tier</span><input name="tier" placeholder="Optional" /></label>
            <label className="fld"><span>Low (BHD)</span><input name="low" type="number" step="0.001" min="0" /></label>
            <label className="fld"><span>Typical (BHD)</span><input name="typical" type="number" step="0.001" min="0" required /></label>
            <label className="fld"><span>High (BHD)</span><input name="high" type="number" step="0.001" min="0" /></label>
            <label className="fld"><span>Per</span><select name="price_unit" defaultValue="sqm"><option>sqm</option><option>L</option><option>piece</option><option>sheet</option></select></label>
            <label className="fld full"><span>Notes</span><input name="notes" /></label>
            <div className="full"><button className="btn sm">Add band</button></div>
          </div>
        </form>
        <div className="sb-card">
          <h3>Bands</h3>
          {rows === null ? <Loader size="inline" /> : rows.length === 0 ? <p className="empty">No bands yet.</p> : (
            <div className="tblwrap"><table className="ptable" style={{ minWidth: 0 }}>
              <thead><tr><th>Material and origin</th><th>BHD per unit</th><th>Applied</th></tr></thead>
              <tbody>{rows.map((m) => (
                <tr key={m.id}>
                  <td><b>{m.material_type}, {m.origin_country}</b><small>{[m.category, m.tier, m.notes].filter(Boolean).join(" · ")}</small></td>
                  <td>{[m.low_bhd, m.typical_bhd, m.high_bhd].map((v) => (v == null ? "–" : v)).join(" / ")} <small>low / typical / high per {m.price_unit}</small></td>
                  <td><label className="chk"><span><input type="checkbox" checked={m.active} onChange={() => toggle(m)} /> {m.active ? "On" : "Off"}</span></label></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      </div>
    </>
  );
}
