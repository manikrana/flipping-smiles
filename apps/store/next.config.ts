import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  transpilePackages: ["@kitabee/core"],
  images: {
    remotePatterns: [
      { hostname: "*.supabase.co" },
    ],
  },
};

export default nextConfig;
