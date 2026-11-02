import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // pdf.js reads document text on the server; kept out of the bundle so its worker loads normally
  serverExternalPackages: ["pdfjs-dist"],
  // signed drawing sheets are read from disk by the sheets route, never served as public files
  outputFileTracingIncludes: { "/api/sheets/[slug]/[code]": ["./private/sheets/**/*"] },
};

export default nextConfig;
