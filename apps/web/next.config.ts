import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  transpilePackages: ["@c4y/shared"],
  // The browser only ever talks to the web origin. /api/* is proxied to the
  // API server, so auth cookies are first-party and there is no CORS to manage.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default config;
