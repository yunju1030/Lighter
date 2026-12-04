"use client";

import { FileCode2, X } from "lucide-react";
import type { CodeGraph, CodeLink, Evidence } from "../lib/journey-analysis";
import { edgeLabel } from "../lib/journey-layout";

function CodeExcerpt({ source }: { source: Evidence }) {
  return <div className="journey-excerpt">
    <strong><FileCode2 size={14} /> {source.file}:{source.line}:{source.column}</strong>
    <pre><code>{source.snippet}</code></pre>
  </div>;
}

export function JourneyEvidence({ graph, edge, close, select, screen }: {
  graph: CodeGraph;
  edge: CodeLink | null;
  close: () => void;
  select: (edge: CodeLink) => void;
  screen: CodeLink["from"];
}) {
  const fromScreen = graph.links.filter(({ from }) => from === screen);
  const title = (id: CodeLink["from"] | undefined) => graph.screens.find((item) => item.id === id)?.title;
  return <section className="journey-evidence" aria-label="동선 소스 근거">
    <div className="journey-evidence-heading">
      <h3>동선 소스 근거</h3>
      {edge && <button className="icon-button" type="button" aria-label="동선 근거 닫기" onClick={close}><X size={16} /></button>}
    </div>
    {edge ? <>
      <p><strong>{edge.trigger}</strong></p>
      <small>{edge.kind === "script" ? "JavaScript" : "HTML"} · {edgeLabel(edge)}</small>
      <p>{title(edge.from)} → {title(edge.to) ?? edge.state ?? "목적지 미확인"}</p>
      {edge.condition && <p className="journey-condition">{edge.condition}</p>}
      {edge.destination && <p><code>{edge.destination}</code></p>}
      <CodeExcerpt source={edge.evidence} />
      {edge.registration && <CodeExcerpt source={edge.registration} />}
    </> : <>
      <div className="journey-evidence-list">
        {fromScreen.filter(({ role }) => role !== "menu" && role !== "back").map((item) => (
          <button type="button" key={item.id} onClick={() => select(item)}>
            <span>{item.trigger}</span><small>{edgeLabel(item)}</small>
          </button>
        ))}
      </div>
      {!!fromScreen.filter(({ role }) => role === "menu" || role === "back").length &&
        <details><summary>공통 메뉴 및 뒤로가기</summary><div className="journey-evidence-list">
          {fromScreen.filter(({ role }) => role === "menu" || role === "back").map((item) =>
            <button type="button" key={item.id} onClick={() => select(item)}>{item.trigger}</button>)}
        </div></details>}
    </>}
  </section>;
}
