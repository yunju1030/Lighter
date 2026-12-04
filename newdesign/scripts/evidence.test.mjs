import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "node:process";
import { test } from "node:test";
import { openEvidenceDb } from "../lib/server/evidence-db.mjs";
import { searchEvidence } from "../lib/server/evidence.mjs";
import { seedEvidence } from "../lib/server/evidence-seed.mjs";

const fixture = "data/lighter-m3-db-tables.json";
const tableNames = Object.keys(JSON.parse(readFileSync(fixture, "utf8")).tables);

function temporaryDatabase(context) {
  const directory = mkdtempSync(join(tmpdir(), "lighter-evidence-"));
  const previousPath = env.LIGHTER_EVIDENCE_DB_PATH;
  env.LIGHTER_EVIDENCE_DB_PATH = join(directory, "test.sqlite");
  context.after(() => {
    if (previousPath === undefined) delete env.LIGHTER_EVIDENCE_DB_PATH;
    else env.LIGHTER_EVIDENCE_DB_PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  });
  return (edit) => {
    const changedFixture = join(directory, "changed-seed.json");
    const input = JSON.parse(readFileSync(fixture, "utf8"));
    edit(input.tables);
    writeFileSync(changedFixture, JSON.stringify(input));
    return changedFixture;
  };
}

function snapshot() {
  const db = openEvidenceDb();
  try {
    assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    return Object.fromEntries(tableNames.map((table) => [table, db.prepare("SELECT * FROM " + table + " ORDER BY rowid").all()]));
  } finally {
    db.close();
  }
}

test("the supplied seed can be restored twice and a dangling reference rolls back earlier updates", (context) => {
  const changeSeed = temporaryDatabase(context);
  const first = seedEvidence(fixture);
  const before = snapshot();
  assert.deepEqual(tableNames.map((table) => first[table].rows), [8, 7, 11, 4, 6, 6, 15, 0]);
  const again = seedEvidence(fixture);
  assert.ok(Object.values(again).every(({ changed }) => changed === 0));
  assert.deepEqual(snapshot(), before);

  const updated = changeSeed((tables) => { tables.source_documents[0].version_label += " (갱신 검증)"; });
  assert.equal(seedEvidence(updated).source_documents.changed, 1);
  const afterUpdate = snapshot();
  const broken = changeSeed((tables) => {
    tables.source_documents[0].version_label += " (롤백 검증)";
    tables.rag_chunks.at(-1).source_id = "missing-source-test-id";
  });
  assert.throws(() => seedEvidence(broken), /FOREIGN KEY constraint failed/);
  assert.deepEqual(snapshot(), afterUpdate);
});

test("keyword and ID retrieval preserve source types, locators and verification notes", (context) => {
  temporaryDatabase(context);
  seedEvidence(fixture);

  const friction = searchEvidence({ query: "cancel_friction", limit: 1 })[0];
  assert.equal(friction.ruleId, "cancel_friction");
  assert.ok(friction.checks.some(({ checkType, source }) => checkType === "statutory_requirement" &&
    source.type === "statute" && source.locator === "제21조의2제1항제4호가목" && source.url.startsWith("https://www.law.go.kr/")));
  assert.ok(friction.cases.some(({ id, sources, verificationNote }) =>
    id === "monitor_2025" && sources.some(({ type }) => type === "monitoring_release") && verificationNote));
  assert.ok(searchEvidence({ query: "구독 해지" }).some(({ ruleId }) => ruleId === "cancel_friction"));
  assert.ok(searchEvidence({ query: "", ruleIds: ["repeated_interference"] })[0].exceptions.some(
    ({ checkType, source }) => checkType === "exception" && source.type === "agency_explanation"));

  const recommendation = searchEvidence({ query: "", ruleIds: ["cancel_discoverability"] })[0];
  assert.equal(recommendation.displayClass, "recommendation");
  assert.equal(recommendation.checks.length, 1);
  assert.equal(recommendation.checks[0].checkType, "agency_recommendation");
  assert.equal(recommendation.checks[0].source.type, "agency_release");
  assert.equal(recommendation.checks[0].source.locator, "p. 2");
  assert.deepEqual(searchEvidence({ query: "", ruleIds: ["unknown-rule"] }), []);
  assert.deepEqual(searchEvidence({ query: "unmatched-evidence-test-term" }), []);
});

test("a pending original cannot supply a rule result", (context) => {
  const changeSeed = temporaryDatabase(context);
  const pending = changeSeed((tables) => {
    tables.rule_checks.find(({ id }) => id === "cancel_entry_visibility").source_id = "F26_FULL";
    tables.rag_chunks.find(({ id }) => id === "check_cancel_entry_visibility").source_id = "F26_FULL";
  });
  seedEvidence(pending);
  assert.deepEqual(searchEvidence({ query: "", ruleIds: ["cancel_discoverability"] }), []);
  const db = openEvidenceDb();
  try {
    assert.throws(() => db.exec("DELETE FROM pattern_rules"), /readonly database/);
  } finally {
    db.close();
  }
});
