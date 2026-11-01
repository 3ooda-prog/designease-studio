"use client";

import { useEffect, useSyncExternalStore } from "react";

type Pref = "light" | "dark" | "system";
const OPTIONS: [Pref, string][] = [["light", "Light"], ["dark", "Night"], ["system", "Auto"]];

// The pre-paint script in layout.tsx writes the saved preference to <html data-theme-pref>; that attribute is the store.
const readPref = () => (document.documentElement.dataset.themePref as Pref) || "system";
function subscribe(cb: () => void) {
  window.addEventListener("de-theme", cb);
  return () => window.removeEventListener("de-theme", cb);
}

function apply(pref: Pref) {
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePref = pref;
  window.dispatchEvent(new CustomEvent("de-theme", { detail: dark ? "dark" : "light" }));
}

export default function ThemeToggle() {
  const pref = useSyncExternalStore(subscribe, readPref, () => "system" as Pref);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (readPref() === "system") apply("system"); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const choose = (p: Pref) => {
    try { localStorage.setItem("de-theme", p); } catch {}
    apply(p);
  };

  return (
    <div className="theme-t" role="group" aria-label="Colour theme">
      {OPTIONS.map(([p, label]) => (
        <button key={p} type="button" aria-pressed={pref === p} onClick={() => choose(p)}>{label}</button>
      ))}
    </div>
  );
}
