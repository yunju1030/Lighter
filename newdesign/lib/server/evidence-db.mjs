import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cwd, env } from "node:process";

export function evidenceDbPath() {
  return resolve(cwd(), env.LIGHTER_EVIDENCE_DB_PATH?.trim() || ".lighter/evidence.sqlite");
}

export function openEvidenceDb({ readonly = true } = {}) {
  const path = evidenceDbPath();
  if (!readonly) mkdirSync(dirname(path), { recursive: true });
  const database = new Database(path, { readonly, fileMustExist: readonly });
  database.pragma("foreign_keys = ON");
  return database;
}
