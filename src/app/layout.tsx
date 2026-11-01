import type { Metadata } from "next";
import { Vollkorn, Work_Sans } from "next/font/google";
import "./prototype.css";
import "./globals.css";

const vollkorn = Vollkorn({ subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"], variable: "--font-display" });
const workSans = Work_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "DesignEase Studio",
  description: "Projects, finishes and the materials marketplace for DesignEase studios.",
  icons: { icon: "/brand/logomark-black.svg" },
};

// Applies the saved theme before first paint so night mode never flashes light.
const themeScript = `try{var t=localStorage.getItem('de-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.dataset.themePref=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${vollkorn.variable} ${workSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style>{`:root{--display:var(--font-display),Georgia,serif;--body:var(--font-body),system-ui,-apple-system,'Segoe UI',sans-serif}`}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
