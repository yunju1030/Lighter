import console from "node:console";
import process, { argv, cwd, env } from "node:process";
import { parseArgs } from "node:util";
import nextEnv from "@next/env";
import { evidenceDbPath } from "../lib/server/evidence-db.mjs";
import { searchEvidence } from "../lib/server/evidence.mjs";
import { seedEvidence } from "../lib/server/evidence-seed.mjs";

const [command, ...args] = argv.slice(2);
nextEnv.loadEnvConfig(cwd(), env.NODE_ENV !== "production");

try {
  if (command === "seed" && args.length <= 1) {
    const tables = seedEvidence(args[0] ?? "data/lighter-m3-db-tables.json");
    console.log(JSON.stringify({ database: evidenceDbPath(), tables }, null, 2));
  } else if (command === "search") {
    const { values } = parseArgs({ args, options: {
      query: { type: "string" }, rule: { type: "string", multiple: true }, limit: { type: "string" },
    } });
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit))) {
      throw new Error("--limit에는 0 이상의 정수를 입력해 주세요.");
    }
    console.log(JSON.stringify(searchEvidence({ query: values.query ?? "", ruleIds: values.rule, limit }), null, 2));
  } else {
    throw new Error("사용법: npm run evidence:seed -- [초기 JSON] 또는 npm run evidence:search -- [--query <검색어>] [--rule <규칙 ID>]");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
