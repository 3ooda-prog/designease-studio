"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Deletes a project after the name is typed back, so a slip of the mouse can't remove real work.
// Stored files go first; the project row then takes its documents, selections, layers and milestones with it.
export default function DeleteProjectButton({ projectId, name }: { projectId: string; name: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function remove() {
    const supabase = createClient();
    setErr("");
    try {
      setBusy("Removing stored documents…");
      const paths: string[] = [];
      const walk = async (prefix: string) => {
        const { data, error } = await supabase.storage.from("documents").list(prefix, { limit: 1000 });
        if (error) throw error;
        for (const e of data ?? []) {
          if (e.id) paths.push(`${prefix}/${e.name}`); else await walk(`${prefix}/${e.name}`);
        }
      };
      await walk(projectId);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await supabase.storage.from("documents").remove(paths.slice(i, i + 100));
        if (error) throw error;
      }
      setBusy("Deleting the project…");
      const { error, count } = await supabase.from("projects").delete({ count: "exact" }).eq("id", projectId);
      if (error) throw error;
      if (!count) throw new Error("You don't have permission to delete this project.");
      router.push("/");
      router.refresh();
    } catch (e) {
      setBusy("");
      setErr(`Couldn't delete: ${(e as { message?: string })?.message ?? e}`);
    }
  }

  const close = () => { if (!busy) { ref.current?.close(); setTyped(""); setErr(""); } };
  return (
    <>
      <button type="button" className="linkb" style={{ color: "var(--wait)" }} onClick={() => ref.current?.showModal()}>Delete project</button>
      <dialog ref={ref} onClose={close} style={{ border: 0, borderRadius: 12, padding: 0, width: "min(460px, calc(100vw - 32px))", background: "var(--surface)", color: "var(--ink)" }}>
        <form method="dialog" onSubmit={(e) => { e.preventDefault(); if (typed.trim() === name.trim()) remove(); }} style={{ padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 style={{ fontSize: 24 }}>Delete {name}?</h2>
          <p style={{ color: "var(--ink-2)", fontSize: 14 }}>This permanently removes the project, its documents and uploaded files, finish selections, mood boards and payment records. It can&apos;t be undone.</p>
          <label className="fld"><span>Type the project name to confirm</span><input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} autoFocus /></label>
          {err && <p className="ferr" role="alert">{err}</p>}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="btn ghostb" onClick={close} disabled={!!busy}>Cancel</button>
            <button type="submit" className="btn" style={{ background: "var(--wait)" }} disabled={typed.trim() !== name.trim() || !!busy}>{busy || "Delete project"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
