"use client";

import { useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";

type Role = "admin" | "designer" | "client" | "supplier";
type Person = { id: string; email: string; full_name: string | null; role: Role; studio_id: string | null; created_at: string };
type Studio = { id: string; name: string; join_code: string };

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bahrain" }).format(new Date(iso));
const slugOf = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "studio"}-${Math.random().toString(36).slice(2, 6)}`;

// Everyone with an account, and the studio each belongs to. Projects belong to a studio,
// so a designer without one can't create any until they link one or are assigned here.
export default function PeoplePage() {
  const supabase = createClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [newStudio, setNewStudio] = useState("");

  const [data, load] = useLoad(async () => {
    const [{ data: people, error }, { data: studios }] = await Promise.all([
      supabase.rpc("admin_list_people"),
      supabase.from("studios").select("id, name, join_code").order("name"),
    ]);
    if (error) setMsg({ text: error.message, err: true });
    return { people: (people ?? []) as Person[], studios: (studios ?? []) as Studio[] };
  });

  async function assign(p: Person, studio_id: string | null) {
    setBusy(p.id); setMsg(null);
    const { error } = await supabase.from("profiles").update({ studio_id }).eq("id", p.id);
    setBusy(null);
    if (error) return setMsg({ text: error.message, err: true });
    const s = data?.studios.find((x) => x.id === studio_id);
    setMsg({ text: s ? `${p.email} is now in ${s.name}.` : `${p.email} is no longer linked to a studio.` });
    load();
  }

  async function createStudio(e: React.FormEvent) {
    e.preventDefault();
    const name = newStudio.trim();
    if (name.length < 2) return;
    setBusy("new"); setMsg(null);
    const { error } = await supabase.from("studios").insert({ name, slug: slugOf(name) });
    setBusy(null);
    if (error) return setMsg({ text: error.message, err: true });
    setNewStudio(""); setMsg({ text: `${name} created. Assign people to it below.` });
    load();
  }

  const people = data?.people ?? [];
  const unlinked = people.filter((p) => !p.studio_id && (p.role === "designer" || p.role === "admin")).length;

  return (
    <>
      <div className="adm-h"><div><h2>People</h2>
        <p>Everyone with an account. Designers need a studio before they can create projects: they can set one up or join with an invite code from their dashboard, or you can assign them here.</p></div>
        {data && <span className="prog">{unlinked ? `${unlinked} without a studio` : "Everyone is linked"}</span>}
      </div>
      {msg && <p className={`auth-msg${msg.err ? " err" : ""}`} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <form className="adm-bar" onSubmit={createStudio}>
        <label className="fld"><span>New studio</span><input value={newStudio} onChange={(e) => setNewStudio(e.target.value)} placeholder="Studio name" maxLength={80} /></label>
        <button type="submit" className="btn sm" disabled={busy === "new" || newStudio.trim().length < 2}>Create studio</button>
      </form>
      <div className="sb-card">
        {data === null ? <Loader size="inline" /> : people.length === 0 ? <p className="empty">No accounts yet.</p> : (
          <div className="tblwrap">
            <table className="ptable">
              <thead><tr><th>Account</th><th>Role</th><th>Joined</th><th>Studio</th></tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.email}</b>{p.full_name && <small>{p.full_name}</small>}</td>
                    <td>{p.role}</td>
                    <td>{when(p.created_at)}</td>
                    <td>
                      <select aria-label={`Studio for ${p.email}`} value={p.studio_id ?? ""} disabled={busy === p.id} onChange={(e) => assign(p, e.target.value || null)}>
                        <option value="">No studio</option>
                        {data.studios.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.join_code})</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
