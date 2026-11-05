"use client";

import { useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";

type Supplier = { id: string; name: string; country: string | null; contact_name: string | null; email: string | null; phone: string | null; website: string | null; notes: string | null; account_user_id: string | null; product_suppliers: { count: number }[]; catalogue_suppliers: { count: number }[] };
type Maker = { id: string; name: string; country: string | null; website: string | null; catalogues: { count: number }[] };

export default function SuppliersPage() {
  const supabase = createClient();
  const [err, setErr] = useState("");

  const [data, load] = useLoad(async () => {
    const [s, m] = await Promise.all([
      supabase.from("suppliers").select("id, name, country, contact_name, email, phone, website, notes, account_user_id, product_suppliers(count), catalogue_suppliers(count)").order("name"),
      supabase.from("manufacturers").select("id, name, country, website, catalogues(count)").order("name"),
    ]);
    return { sup: (s.data ?? []) as unknown as Supplier[], mk: (m.data ?? []) as unknown as Maker[] };
  });
  const sup = data?.sup ?? null, mk = data?.mk ?? null;

  async function add(table: "suppliers" | "manufacturers", e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr("");
    const form = e.currentTarget;
    const rec = Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v).trim() || null]));
    const { error } = await supabase.from(table).insert(rec);
    if (error) { setErr(error.code === "23505" ? `${rec.name} is already listed.` : error.message); return; }
    form.reset(); load();
  }

  return (
    <>
      <div className="adm-h"><div><h2>Suppliers and manufacturers</h2>
        <p>Manufacturers make the product lines; suppliers are the local stockists DesignEase buys through. Link suppliers to a catalogue when you upload it, or from the catalogue page.</p></div></div>
      {err && <p className="auth-msg err" role="alert">{err}</p>}
      <div className="adm-grid">
        <div className="sb-card">
          <h3>Suppliers</h3>
          <form className="adm-form" onSubmit={(e) => add("suppliers", e)}>
            <label className="fld"><span>Name</span><input name="name" required /></label>
            <label className="fld"><span>Country</span><input name="country" defaultValue="Bahrain" /></label>
            <label className="fld"><span>Contact person</span><input name="contact_name" /></label>
            <label className="fld"><span>Phone</span><input name="phone" inputMode="tel" /></label>
            <label className="fld"><span>Email</span><input name="email" type="email" /></label>
            <label className="fld"><span>Website</span><input name="website" type="url" placeholder="https://" /></label>
            <label className="fld full"><span>Notes</span><input name="notes" placeholder="e.g. showroom location, brands carried" /></label>
            <div className="full"><button className="btn sm">Add supplier</button></div>
          </form>
          {sup === null ? <Loader size="inline" /> : sup.length === 0 ? <p className="empty">No suppliers yet.</p> : (
            <div className="tblwrap" style={{ marginTop: 16 }}><table className="ptable" style={{ minWidth: 0 }}>
              <thead><tr><th>Supplier</th><th>Catalogues</th><th>Products</th><th>Portal</th></tr></thead>
              <tbody>{sup.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.name}</b><small>{[s.contact_name, s.phone, s.email, s.country].filter(Boolean).join(" · ")}</small>
                    {s.website && <small style={{ display: "block" }}><a className="linkb" href={s.website} target="_blank" rel="noreferrer">{s.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a></small>}
                    {s.notes && <small style={{ display: "block", marginTop: 2 }}>{s.notes}</small>}</td>
                  <td>{s.catalogue_suppliers[0]?.count ?? 0}</td>
                  <td>{s.product_suppliers[0]?.count ?? 0}</td>
                  <td><small>{s.account_user_id ? "Has an account" : "Not invited yet"}</small></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <p className="dmeta" style={{ marginTop: 10 }}>Coming later: supplier accounts with their own stock and price updates, so marketplace prices show as Confirmed in real time.</p>
        </div>

        <div className="sb-card">
          <h3>Manufacturers</h3>
          <form className="adm-form" onSubmit={(e) => add("manufacturers", e)}>
            <label className="fld"><span>Name</span><input name="name" required /></label>
            <label className="fld"><span>Country</span><input name="country" placeholder="e.g. Italy" /></label>
            <label className="fld full"><span>Website</span><input name="website" type="url" placeholder="https://" /></label>
            <div className="full"><button className="btn sm">Add manufacturer</button></div>
          </form>
          {mk === null ? <Loader size="inline" /> : mk.length === 0 ? <p className="empty">No manufacturers yet.</p> : (
            <div className="tblwrap" style={{ marginTop: 16 }}><table className="ptable" style={{ minWidth: 0 }}>
              <thead><tr><th>Manufacturer</th><th>Country</th><th>Catalogues</th></tr></thead>
              <tbody>{mk.map((m) => (
                <tr key={m.id}><td><b>{m.name}</b>{m.website && <small>{m.website}</small>}</td><td>{m.country}</td><td>{m.catalogues[0]?.count ?? 0}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      </div>
    </>
  );
}
