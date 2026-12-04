"use client";

import { useMemo, useState } from "react";
import type { analyzeWebsiteJourney } from "./journey-adapter";
import { inspectPage } from "./inspection";
import { readPage, type WebsiteWork } from "./archive";
import type { AiFinding } from "./ai-review";

export function JourneyPanel({ work, open, openAi, aiFindings }: {
  work: WebsiteWork;
  open: (page: string, marker?: string) => void;
  openAi: (page: string, index: number) => void;
  aiFindings?: AiFinding[];
}) {
  const [analysis, setAnalysis] = useState<Awaited<ReturnType<typeof analyzeWebsiteJourney>>>();
  const [journey, setJourney] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const route = analysis?.journeys.find(item => item.name === journey);
  const graph = analysis?.graph;
  const screens = graph?.screens.filter(screen => !route || route.steps.some(step => step.screen === screen.id));
  const links = graph?.links.filter(link => !route || route.edges.includes(link.id) || route.branches.includes(link.id));
  const rules = useMemo(() => {
    if (!graph) return [];
    return graph.screens.flatMap(({ id, path }) => {
      try { return inspectPage(readPage(work, path)).findings.map(finding => ({ id, path, finding })); }
      catch { return []; }
    });
  }, [graph, work]);
  const visible = new Set(screens?.map(screen => screen.path));
  async function run() {
    if (busy || analysis) return;
    setBusy(true);
    setError("");
    try {
      const { analyzeWebsiteJourney } = await import("./journey-adapter");
      setAnalysis(await analyzeWebsiteJourney(work));
    } catch {
      setError("파일에서 동선을 분석하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  return <details className="studio-board-details" onToggle={event => { if (event.currentTarget.open) void run(); }}>
    <summary>동선 분석 및 검토</summary>
    {busy && <p role="status">소스에서 동선을 확인하는 중…</p>}
    {error && <p role="alert">{error} <button className="text-button" onClick={() => void run()}>다시 시도</button></p>}
    {graph && <>
      <label>사용자 흐름 <select value={journey} onChange={event => setJourney(event.target.value)}>
        <option value="">전체 화면</option>
        {analysis?.journeys.map(item => <option key={item.name}>{item.name}</option>)}
      </select></label>
      {route && <p>{route.steps.map(item => item.label).join(" → ")}</p>}
      <ul>{screens?.map(screen => <li key={screen.id}>
        <button className="text-button" onClick={() => open(screen.path)}>{screen.heading || screen.path}</button>
      </li>)}</ul>
      <details><summary>전환 조건과 소스 근거</summary>
        {links?.slice(0, 100).map(link => <details key={link.id}>
          <summary>{link.trigger} → {link.destination}{link.condition && " · " + link.condition}</summary>
          <p className="mono">{link.evidence.file}:{link.evidence.line}:{link.evidence.column}</p>
          <pre className="mono">{link.evidence.snippet}</pre>
          {link.registration && <p className="mono">이벤트 등록 · {link.registration.file}:{link.registration.line}</p>}
        </details>)}
      </details>
      <h3>이 동선의 검사 결과</h3>
      <ul>{rules.filter(item => visible.has(item.path)).map(({ path, finding }) => <li key={JSON.stringify([path, finding.id])}>
        <button className="text-button" onClick={() => open(path, finding.id)}>{path} · {finding.label}</button>
      </li>)}
      {aiFindings?.map((finding, index) => visible.has(finding.file) && <li key={index}>
        <button className="text-button" onClick={() => openAi(finding.file, index)}>{finding.file} · {finding.title}</button>
      </li>)}</ul>
    </>}
  </details>;
}
