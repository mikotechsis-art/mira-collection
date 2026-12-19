import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: { serverActions: { bodySizeLimit: "5mb" } }, // an order can have a photo for every item
  turbopack: { root: import.meta.dirname },
};

export default config;
