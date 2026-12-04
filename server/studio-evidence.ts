import { tables } from "../newdesign/data/lighter-m3-db-tables.json";

export function searchStudioEvidence(query: string, ruleId?: string) {
  const normalized = query.normalize("NFC").trim().toLowerCase();
  const terms = [...new Set(normalized.match(/[\p{L}\p{N}_]+/gu) ?? [])].slice(0, 16);
  if (!terms.length && !ruleId) return [];
  const documents = new Map(tables.source_documents
    .filter(source => source.ingestion_status === "summaries_indexable")
    .map(source => [source.id, source]));
  function sourceFor(id: string, locator: string) {
    const source = documents.get(id);
    return source ? { id, title: source.title, url: source.url, locator } : undefined;
  }
  return tables.pattern_rules.flatMap(rule => {
    if (ruleId && rule.id !== ruleId) return [];
    const checks = tables.rule_checks.filter(check => check.rule_id === rule.id).flatMap(check => {
      const source = sourceFor(check.source_id, check.locator);
      return source ? [{ id: check.id, kind: check.check_type, logic: check.logic, required: check.required_evidence, source }] : [];
    });
    const caseIds = new Set(tables.case_rules.filter(link => link.rule_id === rule.id).map(link => link.case_id));
    const cases = tables.case_records.filter(item => caseIds.has(item.id)).flatMap(item => {
      const sources = tables.case_sources.filter(link => link.case_id === item.id).flatMap(link => {
        const source = sourceFor(link.source_id, link.locator);
        return source ? [source] : [];
      });
      return sources.length ? [{ id: item.id, facts: item.facts, verification: item.verification_note, sources }] : [];
    });
    const chunks = tables.rag_chunks.filter(chunk => documents.has(chunk.source_id) &&
      (chunk.rule_id === rule.id || !chunk.rule_id && cases.some(item => item.id === chunk.case_id)));
    if (!checks.length && !cases.length && !chunks.length) return [];
    const searchable = JSON.stringify([rule, checks, cases, chunks]).normalize("NFC").toLowerCase();
    const rank = terms.filter(term => searchable.includes(term)).length;
    if (terms.length && !rank) return [];
    const sources = chunks.flatMap(chunk => {
      const source = sourceFor(chunk.source_id, chunk.locator);
      return source ? [source] : [];
    });
    return [{ id: rule.id, title: rule.title, limits: rule.limit, rank, checks, cases,
      sources: [...new Map(sources.map(source => [source.id + ":" + source.locator, source])).values()] }];
  }).sort((a, b) => Number(b.id === normalized) - Number(a.id === normalized) || b.rank - a.rank || a.id.localeCompare(b.id)).slice(0, 5);
}
