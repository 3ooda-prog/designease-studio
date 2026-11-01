"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ThemeToggle from "@/components/ThemeToggle";

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
    </svg>
  );
}

function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") || "/";
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleOn, setGoogleOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(
    params.get("error") ? { text: "That sign-in link didn't work or has expired. Try again.", err: true } : null);
  const supabase = createClient();

  // Ask Supabase which providers are switched on, so the Google button never leads to a raw error page.
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } })
      .then((r) => r.json())
      .then((s) => setGoogleOn(!!s?.external?.google))
      .catch(() => setGoogleOn(true));
  }, []);
  const redirectTo = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function google() {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) { setBusy(false); setMsg({ text: error.message, err: true }); }
  }

  async function emailLink(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    setBusy(false);
    setMsg(error ? { text: error.message, err: true } : { text: `Check ${email.trim()} for a sign-in link.` });
  }

  return (
    <main className="auth">
      <ThemeToggle />
      <div className="auth-card">
        <img className="logo on-light" src="/brand/horizontal-black.svg" alt="DesignEase" />
        <img className="logo on-dark" src="/brand/horizontal-white.svg" alt="DesignEase" />
        <h1>Sign in</h1>
        <p>Your projects, finishes and documents in one place.</p>
        <button type="button" className="oauth" onClick={google} disabled={busy || googleOn === false}><GoogleMark />Continue with Google</button>
        {googleOn === false && <p className="auth-note">Google sign-in isn&apos;t switched on yet. Use the email link for now.</p>}
        <div className="or">or</div>
        <form className="auth-form" onSubmit={emailLink}>
          <label className="fld"><span>Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.com" required />
          </label>
          <button type="submit" className="btn" disabled={busy}>Email me a sign-in link</button>
        </form>
        {msg && <p className={`auth-msg${msg.err ? " err" : ""}`} role="status">{msg.text}</p>}
        <p className="auth-switch">New here? The same link creates your account.</p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
