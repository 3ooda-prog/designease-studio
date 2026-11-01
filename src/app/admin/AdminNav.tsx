"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/admin/catalogues", "Catalogues"],
  ["/admin/products", "Products"],
  ["/admin/suppliers", "Suppliers and manufacturers"],
  ["/admin/pricing", "Price matrix"],
] as const;

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label="Admin sections">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
