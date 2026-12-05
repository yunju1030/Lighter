import "server-only";
import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cwd, env } from "node:process";
import { tmpdir } from "node:os";
import reference from "../../data/evidence-reference.json" with { type: "json" };

export function evidenceDbPath() {
  return resolve(cwd(), env.LIGHTER_EVIDENCE_DB_PATH?.trim() ||
    (env.VERCEL === "1" ? resolve(tmpdir(), "lighter-reference-v1.sqlite") : ".lighter/evidence.sqlite"));
}

export function openEvidenceDb({ readonly = true } = {}) {
  const path = evidenceDbPath();
  if (!env.LIGHTER_EVIDENCE_DB_PATH?.trim() && !existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    const initialize = new Database(path);
    try {
      initialize.pragma("foreign_keys = ON");
      initialize.transaction(() => {
        initialize.exec(readFileSync(new URL("./evidence-schema.sql", import.meta.url), "utf8"));
        for (const [table, rows] of Object.entries(reference)) {
          if (!rows.length) continue;
          const columns = Object.keys(rows[0]).map((key) => '"' + key.replaceAll('"', '""') + '"');
          const insert = initialize.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`);
          for (const row of rows) insert.run(...Object.keys(rows[0]).map((key) => row[key]));
        }
      }).immediate();
    } finally { initialize.close(); }
  }
  if (!readonly) mkdirSync(dirname(path), { recursive: true });
  const database = new Database(path, { readonly, fileMustExist: readonly });
  database.pragma("foreign_keys = ON");
  return database;
}
