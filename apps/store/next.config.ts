import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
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
