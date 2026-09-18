import type { NextConfig } from "next";

const backend = process.env.SUPPLEMENT_BACKEND_URL || "http://127.0.0.1:8000";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/backend/:path*", destination: `${backend}/:path*` }];
  },
};
export default nextConfig;
