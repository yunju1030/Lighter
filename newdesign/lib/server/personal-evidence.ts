import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import cases from "../../data/pattern-cases.json";
import { personalCriteriaVersion, personalType, personalTypes } from "../personal-criteria";
import { readZipInspectionEnv } from "./env";
import { rankCases } from "../case-ranking";
import { openEvidenceDb } from "./evidence-db.mjs";
import reference from "../../data/evidence-reference.json";
import { searchEvidence } from "./evidence.mjs";

const datasetVersion = createHash("sha256").update(JSON.stringify([cases, personalTypes, reference])).digest("hex");
let indexed = false;
const behaviorCues: [string, RegExp][] = [
  ["숨은갱신", /무료 체험|자동 (?:갱신|결제)|trial|auto.?renew/i],
  ["순차공개 가격책정", /결제|수수료|추가 비용|checkout|mandatory fee/i],
  ["특정옵션의 사전선택", /checked|사전선택|기본 선택|preselected/i],
  ["잘못된 계층구조", /나중에|유지하기|계속 이용|skip|keep subscription/i],
  ["거짓 할인", /할인|특가|할인가|discount/i],
  ["거짓 추천", /추천|별점|리뷰|rating|review/i],
  ["유인 판매", /품절|재고|대체 상품|out of stock/i],
  ["위장 광고", /광고|제휴|sponsored|advertisement/i],
  ["속임수 질문", /수신 거부|동의하지 않|원하지 않|opt.out/i],
  ["취소·탈퇴 등의 방해", /해지|취소|탈퇴|cancel|unsubscribe/i],
  ["숨겨진 정보", /약관|숨김|자세히 보기|terms|disclosure/i],
  ["가격비교 방해", /단위 가격|비교|구성 변경|unit price|compare/i],
  ["반복간섭", /다시 보지|오늘 그만|다시 요청|remind me|show again/i],
];

export function personalEvidenceVersion() {
  if (!indexed) {
    const db = openEvidenceDb({ readonly: false });
    try {
      db.exec("CREATE TABLE IF NOT EXISTS personal_pattern_cases (id TEXT PRIMARY KEY, type TEXT NOT NULL, summary TEXT NOT NULL, kind TEXT NOT NULL); CREATE INDEX IF NOT EXISTS personal_pattern_type ON personal_pattern_cases(type); CREATE TABLE IF NOT EXISTS personal_pattern_import (version TEXT PRIMARY KEY)");
      db.exec("CREATE TABLE IF NOT EXISTS personal_pattern_taxonomy (id TEXT PRIMARY KEY, app_id TEXT NOT NULL UNIQUE, category TEXT NOT NULL, name TEXT NOT NULL, definition TEXT NOT NULL, workbook_row INTEGER NOT NULL, sqlite_rules TEXT NOT NULL)");
      const columns = new Set((db.pragma("table_info(personal_pattern_cases)") as { name: string }[]).map(({ name }) => name));
      for (const column of ["type_id", "color", "source_note", "workbook_sheet", "workbook_cell"]) {
        if (!columns.has(column)) db.exec("ALTER TABLE personal_pattern_cases ADD COLUMN " + column + " TEXT");
      }
      if (!db.prepare("SELECT 1 FROM personal_pattern_import WHERE version = ?").get(datasetVersion)) db.transaction(() => {
        db.exec("DELETE FROM personal_pattern_cases; DELETE FROM personal_pattern_taxonomy; DELETE FROM personal_pattern_import");
        const type = db.prepare("INSERT INTO personal_pattern_taxonomy VALUES (?,?,?,?,?,?,?)");
        for (const item of personalTypes) type.run(item.id, item.appId, item.category, item.name, item.definition, item.row, JSON.stringify(item.sqliteIds));
        const insert = db.prepare("INSERT INTO personal_pattern_cases (id,type,summary,kind,type_id,color,source_note,workbook_sheet,workbook_cell) VALUES (?,?,?,?,?,?,?,?,?)");
        for (const item of cases) insert.run(item.id, item.type, item.summary, item.kind, item.typeId, item.color, item.sourceNote, item.sheet, item.cell);
        db.prepare("INSERT INTO personal_pattern_import VALUES (?)").run(datasetVersion);
      })();
      indexed = true;
    } finally { db.close(); }
  }
  const base = basename(process.cwd()) === "newdesign" ? dirname(process.cwd()) : process.cwd();
  const official = createHash("sha256").update(readFileSync(join(base, "LIGHTER_다크패턴_판정기준표.md"))).digest("hex");
  const config = readZipInspectionEnv();
  const model = "error" in config ? "unconfigured" : config.provider + "/" + config.model;
  const engine = createHash("sha256").update(model).digest("hex").slice(0, 16);
  return `${personalCriteriaVersion}:${datasetVersion}:${official}:${engine}`;
}

export function personalEvidence(types: string[], behavior: string) {
  personalEvidenceVersion();
  const matching = new Set(types);
  for (const [type, cue] of behaviorCues) if (cue.test(behavior)) matching.add(type);
  const db = openEvidenceDb();
  try {
    const rows = db.prepare("SELECT id,type,summary,kind,color,type_id AS typeId FROM personal_pattern_cases").all() as
      { id: string; type: string; summary: string; kind: string; color: string; typeId: string }[];
    const examples = rankCases(rows, behavior, [...matching]);
    const ids = [...new Set([...matching, ...examples.map(({ type }) => type)]
      .flatMap((type) => personalType(type)?.sqliteIds ?? []))];
    return {
      rules: ids.length ? searchEvidence({ query: "", ruleIds: ids, limit: ids.length }) : [],
      cases: examples.map(({ id, type, summary, kind, color, typeId, common, role }) => ({ id, type, summary, kind, color, typeId, common, role })),
    };
  } finally { db.close(); }
}
