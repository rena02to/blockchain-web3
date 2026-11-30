import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  async rewrites() {
    const backend = process.env.BLOCK_TRADE_BACKEND_URL ?? "http://127.0.0.1:8000";
    return [
      // Django API patterns use trailing slashes.
      { source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*/` },
      { source: "/media/:path*", destination: `${backend}/media/:path*` },
    ];
  },
};

export default nextConfig;
