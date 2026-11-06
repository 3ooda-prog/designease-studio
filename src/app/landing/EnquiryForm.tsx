"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Kind = "homeowner" | "studio" | "supplier";
const KINDS: [Kind, string][] = [["homeowner", "I'm building a home"], ["studio", "I run a design studio"], ["supplier", "I supply materials"]];
const COPY: Record<Kind, { lead: string; area: string; areaHint: string; company?: string; message: string }> = {
  homeowner: { lead: "Tell us about your plot and we'll call to book a consultation with a studio.", area: "Where is your plot?", areaHint: "Area or block, e.g. Hamala, block 1018", message: "What are you planning? (optional)" },
  studio: { lead: "Run your client projects on DesignEase. We'll set up your studio and walk your team through it.", area: "Where are you based?", areaHint: "e.g. Manama", company: "Studio name", message: "How many projects do you run a year? (optional)" },
  supplier: { lead: "Send us your catalogues and we'll list your tiles, stone and finishes for studios to pick in 3D.", area: "Showroom location", areaHint: "e.g. Sitra", company: "Company name", message: "What do you supply? (optional)" },
};

// Enquiry form at the foot of the landing page. Links like #enquire-studio open it on that tab.
export default function EnquiryForm() {
  const ref = useRef<HTMLElement>(null);
  const [kind, setKind] = useState<Kind>("homeowner");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const m = location.hash.match(/^#enquire-(homeowner|studio|supplier)$/);
      if (m) { setKind(m[1] as Kind); ref.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const val = (k: string) => { const v = String(f.get(k) ?? "").trim(); return v || null; };
    const row = { kind, name: val("name"), phone: val("phone"), email: val("email"), company: val("company"), area: val("area"), message: val("message") };
    if (!row.name || row.name.length < 2) return setErr("Add your name.");
    if (!row.phone && !row.email) return setErr("Add a phone number or an email so we can reach you.");
    setErr(null); setState("busy");
    const { error } = await createClient().from("enquiries").insert(row);
    if (error) { setState("idle"); setErr(error.message.includes("email") ? "That email doesn't look right." : "That didn't send. Try again in a moment."); return; }
    setState("sent");
  }

  const c = COPY[kind];
  return (
    <section className="lp-enq" id="enquire" ref={ref} aria-labelledby="enq-h">
      <div className="wrap lp-enq-grid">
        <div className="lp-enq-copy">
          <div className="lp-k">Get in touch</div>
          <h2 id="enq-h">Start with a conversation.</h2>
          <p>{c.lead}</p>
          <p className="lp-small">Already working with us? <a className="linkb" href="/login">Sign in</a> to open your project.</p>
        </div>
        <div className="lp-enq-card">
          {state === "sent" ? (
            <div className="lp-sent" role="status">
              <h3>Thank you.</h3>
              <p>We&apos;ve got your details and will be in touch within two working days.</p>
              <button type="button" className="linkb" onClick={() => setState("idle")}>Send another</button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <div className="seg lp-seg" role="group" aria-label="I am">
                {KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setErr(null); }}>{l}</button>)}
              </div>
              <div className="lp-fields">
                <label className="fld"><span>Your name</span><input name="name" autoComplete="name" required /></label>
                {c.company && <label className="fld"><span>{c.company}</span><input name="company" autoComplete="organization" key={kind} /></label>}
                <label className="fld"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" placeholder="+973" /></label>
                <label className="fld"><span>Email</span><input name="email" type="email" autoComplete="email" /></label>
                <label className="fld lp-wide"><span>{c.area}</span><input name="area" placeholder={c.areaHint} key={`a-${kind}`} /></label>
                <label className="fld lp-wide"><span>{c.message}</span><textarea name="message" rows={3} key={`m-${kind}`} /></label>
              </div>
              {err && <p className="lp-err" role="alert">{err}</p>}
              <div className="lp-send">
                <button type="submit" className="btn" disabled={state === "busy"}>{state === "busy" ? "Sending" : kind === "homeowner" ? "Book a consultation" : "Send enquiry"}</button>
                <small>Phone or email is enough. We only use it to reply.</small>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
