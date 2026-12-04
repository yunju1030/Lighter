"use client";

import { useEffect, useRef } from "react";
import type { FlowInspectionResult } from "../lib/inspection-result";

export type FlowInspectionState = { index: number } & (
  | { status: "running" }
  | { status: "failed"; message: string }
  | { status: "done"; result: FlowInspectionResult; unsaved?: true }
);

export function FlowInspection({ state, retry, retrySave, items, focusRequest, canFocus, clearFocus, revisionAction }: {
  state: FlowInspectionState;
  retry: () => void;
  retrySave: () => void;
  items?: readonly { index: number }[];
  focusRequest: object | null;
  canFocus: boolean;
  clearFocus: () => void;
  revisionAction: (index: number) => React.ReactNode;
}) {
  const section = useRef<HTMLElement>(null);
  const firstObservation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusRequest || !canFocus || !firstObservation.current) return;
    section.current?.querySelectorAll("details").forEach((details) => { details.open = true; });
    firstObservation.current.focus({ preventScroll: true });
    firstObservation.current.scrollIntoView({ block: "start" });
  }, [focusRequest, canFocus]);

  return <section ref={section} className="flow-inspection" aria-label="흐름 검사 결과">
    <h3>흐름 검사</h3>
    {state.status === "running" ? <p role="status">선택한 흐름의 코드와 근거를 확인하는 중입니다.</p>
      : state.status === "failed" ? <>
        <p role="alert"><strong>검사 실패</strong> · {state.message}</p>
        <button type="button" className="import-secondary" onClick={retry}>다시 검사</button>
      </> : <>
        {state.unsaved && <>
          <p role="alert">검사 결과를 브라우저에 저장하지 못했습니다. 새로고침하기 전에 다시 저장해 주세요.</p>
          <button type="button" className="import-secondary" onClick={retrySave}>검사 결과 다시 저장</button>
        </>}
        {items && <button type="button" className="import-secondary" onClick={clearFocus}>전체 검사 결과 보기</button>}
        <p role="status"><strong>{state.result.status === "insufficient" ? "근거 부족" : "코드 근거 검토 결과"}</strong></p>
        {!!state.result.observations.length && <p>코드에서 확인 · 브라우저 재현 기록 없음</p>}
        {state.result.observations.map((observation, index) => (!items || items.some((item) => item.index === index)) &&
          <article className="flow-inspection-item" key={index}
            ref={items?.[0]?.index === index ? firstObservation : undefined}
            tabIndex={items?.[0]?.index === index ? -1 : undefined}>
          <h4>관찰 사실</h4><p>{observation.fact}</p>
          {revisionAction(index)}
          <details open>
            <summary>코드 근거</summary>
            {observation.code.map((code, index) => <div className="journey-excerpt" key={`${code.id}:${code.line}:${index}`}>
              <strong>{code.file}:{code.line}</strong>
              <pre><code>{code.text.trim()}</code></pre>
            </div>)}
          </details>
          {observation.rules.map((rule) => <section key={rule.ruleId}>
            <h4>{rule.displayClass === "recommendation" ? "기관 권고" : "관련 검토 기준"}</h4>
            <p>{rule.title} <code>{rule.ruleId}</code></p>
            {!!rule.checked.length && <><h5>확인한 요건</h5><ul>{rule.checked.map((check) => <li key={check.id}>{check.criterion}</li>)}</ul></>}
            {!!rule.missing.length && <><h5>미확인 요건</h5><ul>{rule.missing.map((item) => <li key={item}>{item}</li>)}</ul></>}
            <p>예외 · {rule.exception === "unconfirmed" ? "적용 여부 미확인" : "미검토"}</p>
            <ul>{rule.sources.map((source) => <li key={`${source.id}:${source.locator}`}>
              <a href={source.url} target="_blank" rel="noreferrer">{source.title} · {source.locator}</a>
              <small>{source.type === "statute" ? "법령" : /enforcement|monitoring/.test(source.type) ? "사례·발표" : "지침·자료"}</small>
            </li>)}</ul>
          </section>)}
        </article>)}
        {!items && !!state.result.missing.length && <><h4>미확인 항목</h4><ul>{state.result.missing.map((item) => <li key={item}>{item}</li>)}</ul></>}
        <button type="button" className="import-secondary" onClick={retry}>다시 검사</button>
      </>}
  </section>;
}
