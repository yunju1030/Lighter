"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useViewport } from "@xyflow/react";
import { ArrowRight, ChevronRight, FileCode2, GitFork, Layers, PanelLeft, RotateCw, ScanLine } from "lucide-react";
import styles from "./review-rails.module.css";
import { buildInspectionInput } from "../lib/inspection-input";
import { adjudicatePersonalFlow, inspectCancellationControls, inspectJourneyConditions, inspectPersonalPages, type PersonalFinding, type PersonalImportReview, type PersonalResult } from "../lib/personal-inspection";
import { buildPersonalFlowContext } from "../lib/personal-flow-context";
import { updateProjectRecord } from "../lib/project-storage";
import type { SavedProject } from "../lib/import-project";
import type { ScreenId } from "../lib/domain";
import { FindingCardGroup, FindingRevisionTrigger, type FindingRevisionControls } from "./finding-revision-popover";

type ReviewContext = { findings: PersonalFinding[]; selected?: PersonalFinding;
  workingSource?: boolean; revisions?: FindingRevisionControls; pick: (item: PersonalFinding) => void };
export const PersonalReview = createContext<ReviewContext | null>(null);
export const usePersonalReview = () => useContext(PersonalReview);

export function PersonalReviewProvider({ value, children }: { value: ReviewContext | null; children: ReactNode }) {
  return <PersonalReview.Provider value={value}><FindingCardGroup>{children}</FindingCardGroup></PersonalReview.Provider>;
}

export function ReviewMarker({ item, x, y, selected, pick }: {
  item: PersonalFinding; x: string | number; y: string | number; selected: boolean; pick: () => void;
}) {
  const { zoom } = useViewport();
  const controls = usePersonalReview()?.revisions;
  const glyph = item.severity === "red" ? "!" : "?";
  const props = { className: `personal-review-marker ${item.severity} nodrag nopan`, "data-review-offset": item.offset,
    style: { left: x, top: y, transform: `translate(-50%, -50%) scale(${1 / Math.min(1, Math.max(.05, zoom))})` },
    "aria-label": item.title, "aria-pressed": selected };
  if (controls) return <FindingRevisionTrigger {...props} item={item} controls={controls} select={pick}
    onPointerDown={(event) => event.stopPropagation()}>{glyph}</FindingRevisionTrigger>;
  return <button type="button" {...props} onPointerDown={(event) => event.stopPropagation()}
    onClick={(event) => { event.stopPropagation(); pick(); }}>
    {glyph}<span className="personal-marker-tip" role="tooltip">{item.title}</span>
  </button>;
}

export function PersonalPreviewMarkers({ frame, channel, screen }: {
  frame: RefObject<HTMLIFrameElement | null>; channel: string; screen: ScreenId;
}) {
  const review = usePersonalReview();
  const items = review?.findings.filter((item) => item.screen === screen && item.offset !== undefined) ?? [];
  const offsets = JSON.stringify([...new Set(items.map(({ offset }) => offset))].slice(0, 200));
  const selectedOffset = review?.selected?.screen === screen ? review.selected.offset : undefined;
  const [layout, setLayout] = useState<{ channel: string; points: { offset: number; x: number; y: number }[] }>();
  useEffect(() => {
    const element = frame.current;
    if (!element || offsets === "[]") return;
    function send() { element?.contentWindow?.postMessage({
      channel, type: "personal-review-offsets", offsets: JSON.parse(offsets), selectedOffset,
    }, "*"); }
    function receive(event: MessageEvent) {
      const { data } = event;
      if (event.source !== element?.contentWindow || event.origin !== "null" || data?.channel !== channel ||
        data.type !== "personal-review-points" || !Array.isArray(data.points)) return;
      setLayout({ channel, points: data.points.filter((point: { offset: number; x: number; y: number }) =>
        point && Number.isSafeInteger(point.offset) && Number.isFinite(point.x) && Number.isFinite(point.y)) });
    }
    window.addEventListener("message", receive);
    element.addEventListener("load", send);
    send();
    return () => { window.removeEventListener("message", receive); element.removeEventListener("load", send); };
  }, [channel, frame, offsets, selectedOffset]);
  if (!review || layout?.channel !== channel) return null;
  return <div className="preview-finding-layer">{layout.points.flatMap(({ offset, x, y }) => items.filter((item) => item.offset === offset)
    .map((item, index) => <ReviewMarker key={item.id} item={item} x={x - index * 20} y={y}
      selected={review.selected?.id === item.id} pick={() => review.pick(item)} />))}</div>;
}
type Attempt = { state: "running" | "done" | "failed"; findings: PersonalFinding[]; error?: string; followUp?: string[] };

export function usePersonalInspection(record: SavedProject, index: number | null, account?: string, auto = true) {
  const [entries, setEntries] = useState<Record<string, Attempt>>({});
  const pending = useRef(new Set<string>());
  const memory = useRef(new Map<string, PersonalResult>());
  const current = useRef(record);
  current.current = record;
  const identity = index === null ? "" : JSON.stringify([record.project.id, index,
    record.project.files.map(({ originalVersionId, workingVersionId }) => [originalVersionId, workingVersionId]),
    record.analysis?.journeys[index]]);

  function update(state: Attempt) { setEntries((old) => ({ ...old, [identity]: state })); }

  async function run() {
    if (index === null || pending.current.has(identity)) return;
    pending.current.add(identity);
    const snapshot = current.current;
    let findings: PersonalFinding[] = [];
    const previous = entries[identity];
    if (previous?.state !== "done") update({ state: "running", findings });
    try {
      const [{ findings: rules, hashes }, input, configuration] = await Promise.all([
        inspectPersonalPages(snapshot, index), buildInspectionInput(snapshot, { index }, true),
        fetch("/api/inspection/personal", { cache: "no-store", signal: AbortSignal.timeout(8000) }),
      ]);
      findings = rules;
      if (!input || !configuration.ok) throw new Error("SQLite 검사 근거 또는 흐름을 열지 못했습니다.");
      const { version } = await configuration.json();
      const key = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
        new TextEncoder().encode(JSON.stringify([identity, hashes, input])))), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const saved = memory.current.get(identity) ?? snapshot.personalInspections?.[index];
      if (saved && saved.version === version && saved.key === key && !saved.error) {
        update({ state: "done", findings: saved.findings, followUp: saved.followUp });
        return;
      }
      const context = snapshot.analysis && buildPersonalFlowContext(snapshot.analysis.graph, input.journey, snapshot.analysis.status);
      const cancellation = await inspectCancellationControls(snapshot, input.journey, hashes, context);
      findings = [...findings, ...inspectJourneyConditions(input.journey, hashes), ...cancellation.findings];
      update({ state: "running", findings });
      const response = await fetch("/api/inspection/personal", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, signals: findings, context }), signal: AbortSignal.timeout(62_000) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "흐름 검사에 실패했습니다.");
      const decision = adjudicatePersonalFlow(payload.result, input.journey, hashes, findings, payload.caseIds ?? [], context);
      findings = findings.map((finding) => {
        const addition = decision.findings.find(({ id }) => id === finding.id)?.audit;
        return finding.audit && addition ? { ...finding, audit: { ...finding.audit, ...addition,
          evidence: [...finding.audit.evidence, ...addition.evidence], contributions: ["static", "ai"],
          ruleIds: [...new Set([...finding.audit.ruleIds, ...addition.ruleIds])] } } : finding;
      });
      const followUp = [...new Set([...decision.followUp, ...cancellation.unresolved])];
      const result = { version: payload.version, key, findings, followUp };
      memory.current.set(identity, result);
      void updateProjectRecord(snapshot.project.id, (saved) => ({
        ...saved, personalInspections: { ...saved.personalInspections, [index]: result },
      }), account).catch(() => {});
      update({ state: "done", findings, followUp });
    } catch (error) {
      update({ state: "failed", findings, error: error instanceof Error ? error.message : "흐름 검사에 실패했습니다." });
    } finally { pending.current.delete(identity); }
  }

  useEffect(() => {
    if (auto && identity && entries[identity]?.state !== "failed") void run();
    // A changed flow/source identity starts a new independent request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, auto]);
  const saved = index === null ? undefined : record.personalInspections?.[index];
  return { attempt: entries[identity] ?? (saved && !saved.error
    ? { state: "done" as const, findings: saved.findings, followUp: saved.followUp } : undefined), retry: run };
}

function FindingEvidence({ item }: { item: PersonalFinding }) {
  const audit = item.audit;
  if (!audit) return null;
  return <details className={styles.evidence}>
    <summary>판정 근거와 출처</summary>
    <p>{audit.rationale}</p>
    <dl className={styles.metadata}>
      <dt>공식 유형</dt><dd>{audit.typeId}</dd>
      <dt>판정 기준</dt><dd>{audit.criterionVersion}</dd>
      <dt>분석 방식</dt><dd>{audit.contributions.map((source) => source === "static" ? "정적 검사" : "AI").join(" + ")}</dd>
    </dl>
    {audit.evidence.map(({ file, line, text }, i) => <div className={styles.codeEvidence} key={i}>
      <span>{file} · {line}행</span><code>{text}</code>
    </div>)}
    <dl className={styles.metadata}>
      <dt>적용 기준</dt><dd>{audit.ruleIds.join(", ") || "없음"}</dd>
      <dt>검색 사례</dt><dd>{audit.comparedCaseIds.join(", ") || "없음"}</dd>
      <dt>인용 사례</dt><dd>{audit.citedCaseIds.join(", ") || "없음"}</dd>
    </dl>
  </details>;
}

function inspectionStatus(state: Attempt["state"] | undefined, limited: boolean) {
  if (state === "running") return "검사 중";
  if (state === "failed") return "검사 미완료";
  if (state === "done") return limited ? "일부 확인 필요" : "검사 완료";
  return "검사 전";
}

export function PersonalDetails({ right, studio, team, record, screen, attempt, limitations = [], retry }: {
  right?: boolean; studio?: boolean; team?: boolean; record?: SavedProject; screen?: ScreenId;
  attempt?: Attempt; limitations?: string[]; retry?: () => void;
}) {
  const review = usePersonalReview();
  const item = review?.selected;
  if (!studio) {
    if (!item) return right ? <aside className="rail-section"><p>마커 또는 발견 항목을 선택하세요.</p></aside> : null;
    if (right) return <aside className="rail-section"><h2>확인할 점</h2><p>{item.check}</p></aside>;
    return <section className="rail-section" aria-label="선택한 발견 설명"><h3>{item.title}</h3><p>{item.fact}</p>
      {!!item.steps?.length && <ol>{item.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}<FindingEvidence item={item} />
    </section>;
  }
  if (!item) {
    const page = record?.project.screens.find(({ id }) => id === screen);
    const path = record?.analysis?.graph.screens.find(({ id }) => id === screen)?.path;
    const all = review?.findings ?? [];
    const pageItems = all.filter((finding) => finding.screen === screen);
    const nextItems = pageItems.length ? pageItems : all.slice(0, 1);
    const done = attempt?.state === "done";
    const limited = limitations.length > 0;
    const red = pageItems.filter(({ severity }) => severity === "red").length;
    return <section className={styles.inspector} aria-label="페이지 검사 개요">
      {page && <header className={styles.inspectorTitle}>
        <p className={styles.kicker}><FileCode2 aria-hidden="true" size={14} /> 현재 페이지</p>
        <h3>{page.title}</h3>{path && <p className={styles.filePath}>{path}</p>}
      </header>}
      <section className={styles.detailBlock}><h4>페이지 검사</h4>
        <p className={styles.progress} role="status" data-state={limited && done ? "limited" : attempt?.state}>
          {inspectionStatus(attempt?.state, limited)}</p>
        {done && <dl className={styles.totals} aria-label="현재 페이지 심각도별 발견 수">
          <div><dt><span data-tone="red" />경고</dt><dd>{red}</dd></div>
          <div><dt><span data-tone="yellow" />주의</dt><dd>{pageItems.length - red}</dd></div>
        </dl>}
        {attempt?.state === "failed" && <><p>{attempt.error || "검사 결과를 불러오지 못했습니다."}</p>
          {retry && <button type="button" className={styles.action} onClick={retry}><RotateCw size={14} />다시 검사</button>}</>}
        {limited && done && <div className={styles.limits}>
          <h5>확인이 필요한 이유</h5><p>{limitations[0]}</p>
          {limitations.length > 1 && <details><summary>추가 사유 {limitations.length - 1}개</summary>
            <ul>{limitations.slice(1).map((reason, i) => <li key={i}>{reason}</li>)}</ul>
          </details>}
        </div>}
      </section>
      {!!nextItems.length && review && <section className={styles.detailBlock}>
        <h4>{pageItems.length ? "현재 페이지의 발견" : "이 범위의 발견"}</h4>
        {nextItems.map((finding) => <button key={finding.id} type="button" className={styles.jump} onClick={() => review.pick(finding)}>
          <span className={styles.severityMark} data-tone={finding.severity} aria-hidden="true">{finding.severity === "red" ? "!" : "?"}</span>
          <span>{finding.title}</span><ArrowRight size={15} aria-hidden="true" />
        </button>)}
      </section>}
    </section>;
  }
  return <section className={`${styles.inspector} ${team ? "team-finding-detail" : ""}`} aria-label="선택한 발견 설명">
    <header className={styles.inspectorTitle}>
      <span className={styles.severityLabel} data-tone={item.severity}>{item.severity === "red" ? "경고" : "주의"}</span>
      <h3 data-drawer-heading tabIndex={-1}>{item.title}</h3>
      {item.file && <p className={styles.filePath}><FileCode2 aria-hidden="true" size={13} />{item.file}</p>}
    </header>
    <section className={styles.detailBlock}><h4>발견 내용</h4><p>{item.fact}</p></section>
    <section className={styles.detailBlock}><h4>확인할 점</h4><p>{item.check}</p>
      {review.revisions && <FindingRevisionTrigger className={styles.action} item={item} controls={review.revisions}
        select={() => review.pick(item)}><ScanLine size={15} aria-hidden="true" />수정안 비교<ArrowRight size={14} aria-hidden="true" /></FindingRevisionTrigger>}
    </section>
    {!!item.steps?.length && <section className={styles.detailBlock}><h4>검토 순서</h4>
      <ol>{item.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section>}
    <FindingEvidence item={item} />
  </section>;
}

export function PersonalNavigation({ record, report, index, choose, screen, pickScreen, attempt, retry, collapsed, detailsInPanel = false }: {
  record: SavedProject; report?: PersonalImportReview; index: number | null; choose: (index: number | null) => void; screen: ScreenId; pickScreen: (id: ScreenId) => void;
  attempt?: Attempt; retry: () => void; collapsed?: boolean; detailsInPanel?: boolean;
}) {
  const review = usePersonalReview();
  const journeys = record.analysis?.journeys ?? [];
  const limitations = report?.limitations?.filter((item) => index === null || item.index === index) ??
    (attempt?.followUp?.length ? [{ index: index ?? 0, name: journeys[index ?? 0]?.name ?? "흐름 검사", items: attempt.followUp }] : []);
  const navigation = (report?.navigation ?? []).filter((item) => index === null || item.index === index);
  const decisions = (report?.decisions ?? []).filter((item) => index === null || item.index === index);
  const criterion = !record.project.figma && report && <p>{report.criterionVersion
    ? `판정 기준 ${report.criterionVersion}` : "이전 기준으로 저장된 결과"}</p>;
  const steps = index === null ? record.project.screens.map(({ id, title }) => ({ screen: id, label: title })) : journeys[index]?.steps ?? [];
  const paths = new Map(record.analysis?.graph.screens.map(({ id, path }) => [id, path]));
  const zip = !record.project.figma;
  const findingCount = review?.findings.length ?? 0;
  return <aside className={`rail-content navigation ${zip ? styles.navigation : ""}`} aria-label="프로젝트 흐름" inert={collapsed}>
    <header className={zip ? styles.navHeader : "rail-heading"}>
      {zip && <PanelLeft size={16} aria-hidden="true" />}<h2>{zip ? "프로젝트 탐색" : "Figma 프레임"}</h2>
    </header>
    {journeys.length > 0 && <section className={zip ? styles.section : "rail-section studio-flows"} aria-label="흐름 목록">
      {zip && <div className={styles.label}><h3>흐름 목록</h3><span>{journeys.length}</span></div>}
      <div className={styles.scopeList}>
        <button className={`${styles.row} nav-item studio-all-pages`} type="button" aria-pressed={index === null} onClick={() => choose(null)}>
          <Layers size={15} aria-hidden="true" /><span>전체 페이지</span></button>
        {journeys.map(({ name, steps }, i) => <button className={`${styles.row} nav-item`} key={i} type="button" aria-label={name}
          aria-pressed={index === i} onClick={() => choose(i)}><GitFork size={14} aria-hidden="true" /><span>{name}</span>
          <small className={styles.stepCount}>{steps.length}단계</small></button>)}
      </div>
    </section>}
    <section className={zip ? styles.section : "rail-section studio-pages"} aria-label="페이지 목록">
      {zip && <div className={styles.label}><h3>페이지</h3><span>{steps.length}</span></div>}
      <ol className={`${styles.pageList} nav-list`}>{steps.map((step, i) => <li key={step.screen + i}>
        <button className={`${styles.row} nav-item`} type="button" aria-current={screen === step.screen ? "step" : undefined}
          aria-label={step.label} aria-description={zip ? paths.get(step.screen) : undefined} onClick={() => pickScreen(step.screen)}>
          {zip && <FileCode2 size={15} aria-hidden="true" />}<span className={styles.pageLabel}>{step.label}
            {zip && paths.get(step.screen) && <small>{paths.get(step.screen)}</small>}</span>
        </button>
      </li>)}</ol>
    </section>
    <section className={zip ? styles.section : "rail-section"} aria-label="검사 결과">
      <div className={styles.label}><h3>발견 항목</h3>{(findingCount > 0 || attempt?.state === "done") && <span>{findingCount}</span>}</div>
      {zip && (attempt?.state !== "done" || !findingCount || limitations.length > 0) && <p className={styles.progress} role="status" data-state={limitations.length && attempt?.state === "done" ? "limited" : attempt?.state}>
        {inspectionStatus(attempt?.state, !!limitations.length)}</p>}
      {attempt?.state === "failed" && <><p className={styles.note}>{attempt.error || "검사 결과를 불러오지 못했습니다."}</p>
        <button className={styles.action} type="button" onClick={retry}><RotateCw size={14} />다시 검사</button></>}
      {zip && !findingCount && attempt?.state === "done" && <p className={styles.note}>{limitations.length
        ? "자동 판정된 경고·주의는 없습니다." : "이 범위에서 발견된 항목이 없습니다."}</p>}
      <div className={styles.findings}>{review?.findings.map((item) => {
        const label = <><span className={styles.severityMark} data-tone={item.severity} aria-hidden="true">{item.severity === "red" ? "!" : "?"}</span>
          <span>{item.title}</span><ChevronRight className={styles.chevron} aria-hidden="true" size={13} /></>;
        const props = { className: `${styles.row} nav-item studio-finding`, "aria-pressed": review.selected?.id === item.id };
        return review.revisions ? <FindingRevisionTrigger key={item.id} {...props} item={item} controls={review.revisions}
          select={() => review.pick(item)}>{label}</FindingRevisionTrigger> :
          <button type="button" key={item.id} {...props} onClick={() => review.pick(item)}>{label}</button>;
      })}</div>
      <div className={styles.audit}>
      {!!navigation.length && <details>
        <summary>코드에서 확인한 해지 동선</summary>
        <ul>{navigation.map(({ file, action, destination, outcome, alternative, incomplete, evidence }, i) =>
          <li key={i}>{file} · {action} → {destination} ({evidence}) · {outcome === "redirect" ? "해지 선택과 목적지가 다름" : "완료 화면 연결"}
            {alternative ? " · 코드에 있는 다른 완료 화면 경로 " + alternative : outcome === "redirect" ? " · 확인한 범위에서 직접 완료하는 대체 버튼을 찾지 못함" : ""}
            {incomplete && " · 일부 경로 미확인"}</li>)}</ul>
        <p>완료 화면 연결로 서버의 해지 처리나 청구 중단을 확인할 수 없습니다.</p>
      </details>}
      {!!limitations.length && <details>
        <summary>추가 확인이 필요한 항목</summary>
        {limitations.map(({ name, index, items }) => <div key={index}><strong>{name}</strong>
          <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul></div>)}
      </details>}
      {index === null && !!report?.excluded?.length && <details>
        <summary>검토 제외 · {report.excluded.length}건</summary>
        <ul>{report.excluded.map(({ file, reason }, i) =>
          <li key={i}>{file} · {reason}</li>)}</ul>
      </details>}
      {!!decisions.length && <details>
        <summary>자동 검사 판정 기록</summary>
        {criterion}
        {decisions.map(({ index: scope, entries, initialCaseIds, comparedCaseIds, discardedObservations, coverage }) =>
          <div key={scope}>
            <strong>{journeys[scope]?.name ?? "개별 페이지 검사"} · {coverage === "limited" ? "근거 일부 확인" : "응답 검증 완료"}</strong>
            <p>처음 검색한 사례 {initialCaseIds.join(", ") || "없음"}</p>
            <p>추가 검색 사례 {comparedCaseIds.filter((id) => !initialCaseIds.includes(id)).join(", ") || "없음"}</p>
            {!!discardedObservations && <p>인용 또는 기준 ID 검증을 통과하지 못한 관찰 {discardedObservations}건</p>}
            <ul>{entries.map(({ disposition, fact, ruleId, reason }, i) => <li key={i}>
              {disposition === "finding" ? "발견" : disposition === "excluded" ? "제외" : "추가 확인"} · {ruleId && ruleId + " · "}{fact} · {reason}
            </li>)}</ul>
          </div>)}
      </details>}
      {!!criterion && !decisions.length && <details><summary>검사 기준</summary>{criterion}</details>}
      </div>
      {record.project.figma?.status === "unavailable" && <p role="status">Figma 분석 결과를 받지 못했습니다.</p>}
    </section>
    {!zip && !detailsInPanel && <PersonalDetails />}
  </aside>;
}
