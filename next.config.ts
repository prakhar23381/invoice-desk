import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sample invoices are read from disk by POST /api/runs.
  outputFileTracingIncludes: {
    "/api/runs": ["./fixtures/invoices/files/*.pdf"],
  },
  // Native module used to render PDF pages to images for Grok.
  serverExternalPackages: ["@napi-rs/canvas"],
  cacheComponents: true,
  partialPrefetching: true,
  sassOptions: {
    // Carbon's Sass uses APIs that newer Sass warns about; the warnings come from the package, not our code.
    quietDeps: true,
    silenceDeprecations: ["import", "global-builtin", "legacy-js-api"],
  },
};

export default nextConfig;
