import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-hosted behind nginx on a 512MB box: ship the traced bundle, not all of node_modules.
  output: "standalone",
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
