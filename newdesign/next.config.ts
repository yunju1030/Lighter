import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const inspectionFiles = ["../LIGHTER_다크패턴_판정기준표.md", "../Lighter-library.md", "./lib/server/evidence-schema.sql"];

const config: NextConfig = {
  devIndicators: false,
  turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) },
  outputFileTracingRoot: fileURLToPath(new URL("..", import.meta.url)),
  outputFileTracingIncludes: {
    "/api/personal-projects": ["./lib/server/personal-project-schema.sql"],
    "/api/personal-projects/**": ["./lib/server/personal-project-schema.sql"],
    "/api/inspection/personal": inspectionFiles,
    "/api/teams/*/inspection": inspectionFiles,
    "/api/inspection/flow": ["./lib/server/evidence-schema.sql"],
    "/api/review-history": ["./lib/server/*-schema.sql"],
    "/api/teams": ["./lib/server/*-schema.sql"],
    "/api/teams/**": ["./lib/server/*-schema.sql"],
    "/api/figma/**": ["./lib/server/*-schema.sql"],
  },
};

export default config;
