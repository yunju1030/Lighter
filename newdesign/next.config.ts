import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  devIndicators: false,
  turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) },
  outputFileTracingRoot: fileURLToPath(new URL("..", import.meta.url)),
  outputFileTracingIncludes: {
    "/api/inspection/personal": ["../LIGHTER_다크패턴_판정기준표.md", "../Lighter-library.md", "./lib/server/evidence-schema.sql"],
    "/api/inspection/flow": ["./lib/server/evidence-schema.sql"],
    "/api/teams": ["./lib/server/*-schema.sql"],
    "/api/teams/**": ["./lib/server/*-schema.sql"],
    "/api/figma/**": ["./lib/server/*-schema.sql"],
  },
};

export default config;
