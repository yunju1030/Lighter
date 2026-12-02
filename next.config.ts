import type { NextConfig } from "next";

const config: NextConfig = {
  logging: { incomingRequests: { ignore: [/\/api\/auth\//, /\/invite\//, /\/api\/figma\//] } },
  async headers() {
    return [{ source: "/invite/:token", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }];
  },
};
export default config;

