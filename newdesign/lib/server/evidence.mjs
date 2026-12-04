import "server-only";
import { openEvidenceDb } from "./evidence-db.mjs";

const available = "s.ingestion_status = 'summaries_indexable'";
const sourceColumns = `
  s.id AS sourceId, s.source_type AS sourceType, s.title AS sourceTitle, s.url AS sourceUrl,
  s.ingestion_status AS ingestionStatus`;

const findRules = `
  WITH
  terms AS (SELECT value AS term FROM json_each(@terms)),
  requested AS (SELECT value AS id FROM json_each(@ruleIds)),
  available_sources AS (
    SELECT id, title FROM source_documents s WHERE ${available}
  ),
  documents AS (
    SELECT c.rule_id, c.logic || ' ' || c.required_evidence || ' ' || c.locator || ' ' || s.title AS content
    FROM rule_checks c JOIN available_sources s ON s.id = c.source_id
    UNION ALL
    SELECT cr.rule_id, r.facts || ' ' || coalesce(r.entity, '') || ' ' || coalesce(r.case_number, '') || ' ' || cs.locator
    FROM case_rules cr JOIN case_records r ON r.id = cr.case_id
    JOIN case_sources cs ON cs.case_id = r.id JOIN available_sources s ON s.id = cs.source_id
    UNION ALL
    SELECT coalesce(c.rule_id, cr.rule_id), c.search_text || ' ' || c.keywords || ' ' || c.locator
    FROM rag_chunks c JOIN available_sources s ON s.id = c.source_id
    LEFT JOIN case_rules cr ON c.rule_id IS NULL AND cr.case_id = c.case_id
    WHERE c.rule_id IS NOT NULL OR cr.rule_id IS NOT NULL
  ),
  ranking AS (
    SELECT p.id, p.title, p.display_class AS displayClass, p."limit" AS reviewLimits,
      (SELECT count(*) FROM terms t WHERE
        instr(lower(p.id || ' ' || p.title || ' ' || p."limit"), t.term) > 0 OR
        EXISTS (SELECT 1 FROM documents d WHERE d.rule_id = p.id AND instr(lower(d.content), t.term) > 0)
      ) AS matchedTerms
    FROM pattern_rules p
    WHERE (NOT EXISTS (SELECT 1 FROM requested) OR p.id IN (SELECT id FROM requested))
      AND EXISTS (SELECT 1 FROM documents d WHERE d.rule_id = p.id)
  )
  SELECT id, title, displayClass, reviewLimits
  FROM ranking
  WHERE matchedTerms > 0 OR NOT EXISTS (SELECT 1 FROM terms)
  ORDER BY (lower(id) = @query) DESC, matchedTerms DESC, id
  LIMIT @limit`;

/** @typedef {{ sourceId: string, sourceType: string, sourceTitle: string, sourceUrl: string, locator: string, ingestionStatus: string }} SourceRow */
/** @typedef {{ id: string, type: string, title: string, url: string, locator: string, ingestionStatus: string }} EvidenceSource */
/** @typedef {{ id: string, checkType: string, logic: string, requiredEvidence: string, source: EvidenceSource }} EvidenceCheck */
/** @typedef {{ id: string, caseNumber: string | null, entity: string | null, facts: string, historicalBasis: string | null, verificationNote: string, caseType: string, relationship: string, sources: EvidenceSource[] }} EvidenceCase */
/** @typedef {{ ruleId: string, title: string, displayClass: string, checks: EvidenceCheck[], exceptions: EvidenceCheck[], reviewLimits: string, cases: EvidenceCase[], sources: EvidenceSource[] }} EvidenceResult */

/** @param {SourceRow} row @returns {EvidenceSource} */
function sourceFor(row) {
  return { id: row.sourceId, type: row.sourceType, title: row.sourceTitle,
    url: row.sourceUrl, locator: row.locator, ingestionStatus: row.ingestionStatus };
}

/**
 * Search only source-backed checks, cases, and indexed text.
 * Supply an empty query for exact rule-ID lookup.
 * @param {{ query: string, ruleIds?: string[], limit?: number }} input
 * @returns {EvidenceResult[]}
 */
export function searchEvidence({ query, ruleIds = [], limit = 10 }) {
  const normalized = query.normalize("NFC").trim().toLowerCase();
  const terms = [...new Set(normalized.match(/[\p{L}\p{N}_]+/gu) ?? [])].slice(0, 16);
  const ids = [...new Set(ruleIds.map((id) => id.trim()).filter(Boolean))].slice(0, 100);
  const cap = Number.isFinite(limit) ? Math.max(0, Math.min(50, Math.floor(limit))) : 10;
  if ((!terms.length && !ids.length) || !cap) return [];

  const database = openEvidenceDb();
  try {
    const checksForRule = database.prepare(`
      SELECT c.id, c.check_type AS checkType, c.logic, c.required_evidence AS requiredEvidence, c.locator, ${sourceColumns}
      FROM rule_checks c JOIN source_documents s ON s.id = c.source_id
      WHERE c.rule_id = ? AND ${available}
      ORDER BY CASE c.check_type WHEN 'statutory_requirement' THEN 0 WHEN 'applicability' THEN 1 ELSE 2 END, c.id`);
    const casesForRule = database.prepare(`
      SELECT r.id, r.case_number AS caseNumber, r.entity, r.facts, r.historical_basis AS historicalBasis,
             r.verification_note AS verificationNote, r.case_type AS caseType, cr.role AS relationship
      FROM case_rules cr JOIN case_records r ON r.id = cr.case_id
      WHERE cr.rule_id = ? AND EXISTS (
        SELECT 1 FROM case_sources cs JOIN source_documents s ON s.id = cs.source_id
        WHERE cs.case_id = r.id AND ${available}
      )
      ORDER BY r.id`);
    const sourcesForCase = database.prepare(`
      SELECT cs.locator, ${sourceColumns}
      FROM case_sources cs JOIN source_documents s ON s.id = cs.source_id
      WHERE cs.case_id = ? AND ${available}
      ORDER BY cs.source_id`);
    const sourcesForChunks = database.prepare(`
      SELECT c.locator, ${sourceColumns}
      FROM rag_chunks c JOIN source_documents s ON s.id = c.source_id
      WHERE ${available} AND (c.rule_id = @ruleId OR (c.rule_id IS NULL AND c.case_id IN
        (SELECT case_id FROM case_rules WHERE rule_id = @ruleId
          AND EXISTS (SELECT 1 FROM case_sources cs JOIN source_documents s ON s.id = cs.source_id
            WHERE cs.case_id = case_rules.case_id AND ${available}))))
      ORDER BY c.id`);

    return database.transaction(() => {
      const rules = database.prepare(findRules).all({
        terms: JSON.stringify(terms), ruleIds: JSON.stringify(ids), query: normalized, limit: cap,
      });
      return rules.map(({ id, title, displayClass, reviewLimits }) => {
        const allChecks = checksForRule.all(id).map((row) => ({
          id: row.id, checkType: row.checkType, logic: row.logic,
          requiredEvidence: row.requiredEvidence, source: sourceFor(row),
        }));
        const cases = casesForRule.all(id).map((row) => ({
          ...row, sources: sourcesForCase.all(row.id).map(sourceFor),
        }));
        const sources = new Map();
        for (const source of [...allChecks.map(({ source }) => source), ...cases.flatMap(({ sources }) => sources),
          ...sourcesForChunks.all({ ruleId: id }).map(sourceFor)]) {
          sources.set(JSON.stringify([source.id, source.locator]), source);
        }
        return {
          ruleId: id, title, displayClass,
          checks: allChecks.filter(({ checkType }) => checkType !== "exception"),
          exceptions: allChecks.filter(({ checkType }) => checkType === "exception"),
          reviewLimits, cases, sources: [...sources.values()],
        };
      });
    })();
  } finally {
    database.close();
  }
}
