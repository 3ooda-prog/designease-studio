"use client";

import { useState } from "react";
import Loader from "@/components/Loader";
import { useLoad } from "@/lib/useLoad";
import { createClient } from "@/lib/supabase/client";

type Kind = "homeowner" | "studio" | "supplier";
type Enquiry = { id: string; kind: Kind; name: string; phone: string | null; email: string | null; company: string | null; area: string | null; message: string | null; handled: boolean; created_at: string };

const KIND_LABEL: Record<Kind, string> = { homeowner: "Homeowner", studio: "Studio", supplier: "Supplier" };
const AREA_LABEL: Record<Kind, string> = { homeowner: "Plot", studio: "Based in", supplier: "Showroom" };
const SHOWS = [["open", "Open"], ["handled", "Handled"], ["all", "All"]] as const;
const KINDS = [["all", "Everyone"], ["homeowner", "Homeowners"], ["studio", "Studios"], ["supplier", "Suppliers"]] as const;

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bahrain" }).format(new Date(iso));
const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const waHref = (p: string) => { let d = p.replace(/\D/g, ""); if (d.length === 8) d = `973${d}`; return `https://wa.me/${d}`; };

// Enquiries sent from the public landing page. Work through them here; suppliers can be added straight to the supplier list.
export default function EnquiriesPage() {
  const supabase = createClient();
  const [show, setShow] = useState<(typeof SHOWS)[number][0]>("open");
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const [rows, load, setRows] = useLoad(async () => {
    const { data } = await supabase.from("enquiries").select("id, kind, name, phone, email, company, area, message, handled, created_at").order("created_at", { ascending: false });
    return (data ?? []) as Enquiry[];
  });

  async function setHandled(e: Enquiry, handled: boolean) {
    setBusy(e.id); setMsg(null);
    const { error } = await supabase.from("enquiries").update({ handled }).eq("id", e.id);
    setBusy(null);
    if (error) return setMsg({ text: error.message, err: true });
    setRows((r) => r?.map((x) => (x.id === e.id ? { ...x, handled } : x)) ?? r);
    window.dispatchEvent(new Event("de-enquiries"));
  }

  async function addSupplier(e: Enquiry) {
    setBusy(e.id); setMsg(null);
    const name = e.company || e.name;
    const { error } = await supabase.from("suppliers").insert({
      name, contact_name: e.company ? e.name : null, phone: e.phone, email: e.email, country: "Bahrain",
      notes: [e.area && `Showroom: ${e.area}`, e.message].filter(Boolean).join(". ") || null,
    });
    if (error) { setBusy(null); return setMsg({ text: error.code === "23505" ? `${name} is already in the supplier list.` : error.message, err: true }); }
    await supabase.from("enquiries").update({ handled: true }).eq("id", e.id);
    setBusy(null);
    setMsg({ text: `${name} added to Suppliers and manufacturers.` });
    load();
    window.dispatchEvent(new Event("de-enquiries"));
  }

  const all = rows ?? [];
  const open = all.filter((e) => !e.handled).length;
  const shown = all.filter((e) => (show === "all" || (show === "open") !== e.handled) && (kind === "all" || e.kind === kind));

  return (
    <>
      <div className="adm-h"><div><h2>Enquiries</h2>
        <p>Sent from the landing page by homeowners asking for a consultation, studios asking to join and suppliers asking to list. Mark each one handled once you&apos;ve replied.</p></div>
        {rows && <span className="prog">{open ? `${open} open` : "All handled"}</span>}
      </div>
      {msg && <p className={`auth-msg${msg.err ? " err" : ""}`} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <div className="adm-bar">
        <div className="seg" role="group" aria-label="Show">
          {SHOWS.map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
        </div>
        <div className="seg" role="group" aria-label="From">
          {KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
        </div>
      </div>
      <div className="sb-card">
        {rows === null ? <Loader size="inline" /> : shown.length === 0 ? (
          <p className="empty">{all.length === 0 ? "No enquiries yet. They arrive here when someone sends the form on the landing page." : show === "open" ? "Nothing open. You're all caught up." : "No enquiries match."}</p>
        ) : (
          <ul className="enq-list">
            {shown.map((e) => (
              <li key={e.id} className={e.handled ? "done" : ""}>
                <div className="enq-who">
                  <div className="enq-top"><span className={`st enq-${e.kind}`}>{KIND_LABEL[e.kind]}</span><time dateTime={e.created_at}>{when(e.created_at)}</time></div>
                  <b>{e.name}</b>
                  {e.company && <small>{e.company}</small>}
                  {e.area && <small>{AREA_LABEL[e.kind]}: {e.area}</small>}
                </div>
                <div className="enq-body">
                  {e.message ? <p>{e.message}</p> : <p className="enq-none">No message.</p>}
                  <div className="enq-contact">
                    {e.phone && <><a className="linkb" href={telHref(e.phone)}>{e.phone}</a><a className="linkb" href={waHref(e.phone)} target="_blank" rel="noreferrer">WhatsApp</a></>}
                    {e.email && <a className="linkb" href={`mailto:${e.email}?subject=${encodeURIComponent("Your DesignEase enquiry")}`}>{e.email}</a>}
                  </div>
                </div>
                <div className="enq-act">
                  {e.kind === "supplier" && !e.handled && <button type="button" className="btn ghostb" disabled={busy === e.id} onClick={() => addSupplier(e)}>Add as supplier</button>}
                  {e.handled
                    ? <><span className="st approved">Handled</span><button type="button" className="linkb" disabled={busy === e.id} onClick={() => setHandled(e, false)}>Reopen</button></>
                    : <button type="button" className="btn sm" disabled={busy === e.id} onClick={() => setHandled(e, true)}>Mark handled</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
