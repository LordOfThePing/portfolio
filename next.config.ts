import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Produces .next/standalone/ with server.js + pruned node_modules so the
  // Docker runtime image can be built from scratch without pnpm install.
  output: "standalone",
};

export default nextConfig;
