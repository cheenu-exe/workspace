import type { NextConfig } from "next";

const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";
if (process.env.VERCEL && !process.env.API_ORIGIN) {
  throw new Error("API_ORIGIN must be set for Vercel builds");
}

const nextConfig: NextConfig = {
  // Same-origin API: the browser never talks to Render directly, so session
  // cookies stay first-party and no CORS is needed.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
