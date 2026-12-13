import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    localPatterns: [
      { pathname: "/api/generated-files/**" },
      { pathname: "/api/files/**" },
    ],
  },
  async headers() {
    return [
      {
        // Pages are never cached. Archived gallery photos are left out: this header would
        // override the one their route sets, and the browser would download them again on
        // every visit.
        source: "/((?!api/generated-files/).*)",
        headers: [{ key: "Cache-Control", value: "no-store, must-revalidate" }],
      },
    ];
  },
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        poll: 1000,
        aggregateTimeout: 300,
      };
    }
    return config;
  },
};

export default nextConfig;
