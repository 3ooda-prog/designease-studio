"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Shown to a signed-in designer whose account has no studio yet: projects and clients
// belong to a studio, so they set up their own or join one with a member's invite code.
export default function StudioLink({ onLinked }: { onLinked?: (studio: string) => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const supabase = createClient();
    const res = mode === "create"
      ? await supabase.rpc("create_my_studio", { studio_name: name })
      : await supabase.rpc("join_studio", { code });
    setBusy(false);
    if (res.error) return setErr(res.error.message);
    const studio = mode === "create" ? name.trim() : String(res.data);
    onLinked?.(studio);
    router.refresh();
  }

  return (
    <form className="slink" onSubmit={submit}>
      <h3>Link your studio</h3>
      <p className="wlead">Projects belong to a studio. Set up your own, or join your team&apos;s with the invite code a member can see on their dashboard.</p>
      <div className="seg" role="group" aria-label="Studio">
        <button type="button" aria-pressed={mode === "create"} onClick={() => { setMode("create"); setErr(""); }}>Set up a new studio</button>
        <button type="button" aria-pressed={mode === "join"} onClick={() => { setMode("join"); setErr(""); }}>Join with a code</button>
      </div>
      <div className="fgrid">
        {mode === "create"
          ? <label className="fld full"><span>Studio name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Noor Interiors" maxLength={80} required minLength={2} autoComplete="organization" /></label>
          : <label className="fld full"><span>Invite code</span><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="6 letters and numbers, e.g. 4F9A2C" maxLength={12} required autoComplete="off" spellCheck={false} /></label>}
      </div>
      {err && <p className="auth-msg err" role="alert">{err}</p>}
      <div className="slink-act">
        <button type="submit" className="btn" disabled={busy}>{busy ? "Linking…" : mode === "create" ? "Create studio" : "Join studio"}</button>
      </div>
    </form>
  );
}
