"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const TABS = [
  ["/admin/catalogues", "Catalogues"],
  ["/admin/products", "Products"],
  ["/admin/suppliers", "Suppliers and manufacturers"],
  ["/admin/pricing", "Price matrix"],
  ["/admin/enquiries", "Enquiries"],
  ["/admin/people", "People"],
] as const;

export default function AdminNav() {
  const path = usePathname();
  const [open, setOpen] = useState(0);
  // open enquiries, refreshed as you move between tabs so marking them handled clears the badge
  useEffect(() => {
    const count = () => createClient().from("enquiries").select("id", { count: "exact", head: true }).eq("handled", false)
      .then(({ count }) => setOpen(count ?? 0));
    count();
    window.addEventListener("de-enquiries", count); // the inbox fires this after each change
    return () => window.removeEventListener("de-enquiries", count);
  }, [path]);
  return (
    <nav className="adm-nav" aria-label="Admin sections">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
          {label}{href === "/admin/enquiries" && open > 0 && <span className="adm-badge" aria-label={`${open} open`}>{open}</span>}
        </Link>
      ))}
    </nav>
  );
}
