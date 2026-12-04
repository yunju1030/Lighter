import "server-only";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { openEvidenceDb } from "./evidence-db.mjs";

const schema = new URL("./evidence-schema.sql", import.meta.url);
const primaryKeys = {
  source_documents: ["id"],
  pattern_rules: ["id"],
  rule_checks: ["id"],
  case_records: ["id"],
  case_rules: ["case_id", "rule_id"],
  case_sources: ["case_id", "source_id"],
  rag_chunks: ["id"],
  rag_embeddings: ["chunk_id", "model_id"],
};

// SQL identifiers come exclusively from the fixed table list and SQLite's schema.
const identifier = (name) => '"' + name.replaceAll('"', '""') + '"';

export function seedEvidence(path) {
  const seed = JSON.parse(readFileSync(path, "utf8"));
  const tables = Object.keys(primaryKeys);
  if (!seed?.tables || !seed.contract?.primary_keys ||
      Object.keys(seed.tables).length !== tables.length ||
      Object.keys(seed.contract.primary_keys).length !== tables.length ||
      !tables.every((table) => Array.isArray(seed.tables[table]) &&
        JSON.stringify(seed.contract.primary_keys[table]) === JSON.stringify(primaryKeys[table]))) {
    throw new Error("초기 JSON의 tables 또는 contract.primary_keys가 스키마와 일치하지 않습니다.");
  }
  if (seed.tables.rag_embeddings.length) throw new Error("이번 단계의 seed에는 임베딩을 적재할 수 없습니다.");

  const ddl = readFileSync(schema, "utf8");
  const database = openEvidenceDb({ readonly: false });
  try {
    return database.transaction(() => {
      database.exec(ddl);
      const summary = {};
      for (const table of tables) {
        const name = identifier(table);
        const keys = primaryKeys[table];
        const columns = database.pragma('table_info(' + name + ')').map(({ name }) => name);
        const updates = columns.filter((column) => !keys.includes(column)).map(identifier);
        const statement = database.prepare(
          'INSERT INTO ' + name + ' (' + columns.map(identifier).join(", ") + ') VALUES (' + columns.map(() => "?").join(", ") + ')' +
          ' ON CONFLICT (' + keys.map(identifier).join(", ") + ') DO UPDATE SET ' +
          updates.map((column) => column + ' = excluded.' + column).join(", ") + ' WHERE ' +
          updates.map((column) => column + ' IS NOT excluded.' + column).join(" OR ")
        );
        const seen = new Set();
        let changed = 0;
        for (const [index, row] of seed.tables[table].entries()) {
          const label = table + "[" + index + "]";
          if (!row || typeof row !== "object" || Array.isArray(row) ||
              Object.keys(row).some((column) => !columns.includes(column)) ||
              keys.some((key) => typeof row[key] !== "string" || !row[key].trim())) {
            throw new Error(label + "의 필드 또는 기본키가 올바르지 않습니다.");
          }
          const tuple = JSON.stringify(keys.map((key) => row[key]));
          if (seen.has(tuple)) throw new Error(label + "의 기본키가 seed 안에서 중복됩니다.");
          seen.add(tuple);
          try {
            changed += statement.run(...columns.map((column) => row[column] ?? null)).changes;
          } catch (error) {
            throw new Error(label + "을 적재하지 못했습니다. " + error.message, { cause: error });
          }
        }
        summary[table] = { rows: database.prepare('SELECT count(*) AS count FROM ' + name).get().count, changed };
      }
      if (database.pragma("foreign_key_check").length) throw new Error("SQLite 외래키 검증에 실패했습니다.");
      return summary;
    }).immediate();
  } finally {
    database.close();
  }
}
