"use client";

import { useState, type FormEvent } from "react";
import type { searchStudioEvidence } from "../../server/studio-evidence";

export function EvidenceSearch({ initial = "", rule }: { initial?: string; rule?: string }) {
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<ReturnType<typeof searchStudioEvidence>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !query.trim() && !rule) return;
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ query: query.trim() });
      if (!query.trim() && rule) params.set("rule", rule);
      const response = await fetch("/api/studio-evidence?" + params);
      if (!response.ok) throw new Error();
      setResults(await response.json());
    } catch {
      setError("근거를 검색하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="panel account-panel">
    <summary>로컬 근거 검색</summary>
    <form onSubmit={search}>
      <label>규칙 또는 사례 <input value={query} maxLength={180} onChange={event => setQuery(event.target.value)} /></label>
      <button type="submit" className="button secondary" disabled={busy || !query.trim() && !rule}>{busy ? "검색 중…" : "검색"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {results?.length === 0 && <p role="status">일치하는 근거가 없어요.</p>}
    {results?.map(result => <article key={result.id}>
      <h3>{result.title}</h3><p>{result.limits}</p>
      {result.checks.map(check => <section key={check.id}>
        <p>{check.kind === "exception" && <strong>예외 · </strong>}{check.logic}</p>
        <p>{check.required}</p>
        <a href={check.source.url}>{check.source.title} · {check.source.locator}</a>
      </section>)}
      {result.cases.map(item => <section key={item.id}><p>{item.facts}</p><p>{item.verification}</p>
        {item.sources.map(source => <p key={source.id + source.locator}><a href={source.url}>{source.title} · {source.locator}</a></p>)}
      </section>)}
      <ul>{result.sources.map(source => <li key={source.id + source.locator}><a href={source.url}>{source.title} · {source.locator}</a></li>)}</ul>
    </article>)}
  </details>;
}
