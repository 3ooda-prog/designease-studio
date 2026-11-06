import { Suspense } from "react";
import Link from "next/link";
import Loader from "@/components/Loader";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import TopBar from "@/components/TopBar";
import AdminNav from "./AdminNav";
import { createClient } from "@/lib/supabase/server";
import "./admin.css";

// Reads the session cookie, so it streams inside Suspense rather than blocking prerender.
async function AdminGate({ children }: { children: React.ReactNode }) {
  await connection(); // per request: the gate depends on who is signed in
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).maybeSingle();
  if (profile?.role !== "admin") redirect("/");

  return (
    <div>
      <TopBar studio="Marketplace admin" email={user?.email}>
        <Link href="/" className="linkb">All projects</Link>
      </TopBar>
      <div className="wrap adm">
        <AdminNav />
        {children}
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<div className="wrap adm"><Loader label="Opening the admin" /></div>}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}
