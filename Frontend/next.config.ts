import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/outcomes", destination: "/incidents", permanent: true }];
  },
};

export default nextConfig;
