import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sample invoices are read from disk by POST /api/runs.
  outputFileTracingIncludes: {
    "/api/runs": ["./fixtures/invoices/files/*.pdf"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
