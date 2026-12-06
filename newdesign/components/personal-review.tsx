"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useViewport } from "@xyflow/react";
import { ArrowLeft, ArrowRight, ChevronRight, FileCode2, GitFork, Layers, PanelLeft, RotateCw, ScanLine } from "lucide-react";
import styles from "./review-rails.module.css";
import { buildInspectionInput } from "../lib/inspection-input";
import { adjudicatePersonalFlow, inspectCancellationControls, inspectJourneyConditions, inspectPersonalPages, type PersonalFinding, type PersonalImportReview, type PersonalResult } from "../lib/personal-inspection";
import { inspectionPages } from "../lib/personal-import-review";
import { personalCriteriaVersion } from "../lib/personal-criteria";
import { inspectionStatusLabel } from "./studio-toolbar";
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
type Attempt = Pick<PersonalResult, "findings" | "error" | "followUp" | "coverageNotes"> & { state: "running" | "done" | "failed" };

export function usePersonalInspection(record: SavedProject, index: number | null, account?: string, auto = true) {
  const [entries, setEntries] = useState<Record<string, Attempt>>({});
  const pending = useRef(new Set<string>());
  const memory = useRef(new Map<string, PersonalResult>());
  const identity = index === null ? "" : JSON.stringify([record.project.id, index,
    record.project.files.map(({ originalVersionId, workingVersionId }) => [originalVersionId, workingVersionId]),
    record.analysis?.journeys[index]]);

  function update(state: Attempt) { setEntries((old) => ({ ...old, [identity]: state })); }

  async function run() {
    if (index === null || pending.current.has(identity)) return;
    pending.current.add(identity);
    const snapshot = record;
    try {
      const [{ findings: rules, hashes }, input, configuration] = await Promise.all([
        inspectPersonalPages(snapshot, index), buildInspectionInput(snapshot, { index }, true),
        fetch("/api/inspection/personal", { cache: "no-store", signal: AbortSignal.timeout(8000) }),
      ]);
      if (!input || !configuration.ok) throw new Error("검사 기준이나 페이지 흐름을 불러오지 못했어요. 다시 검사해 주세요.");
      const { version } = await configuration.json();
      const key = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
        new TextEncoder().encode(JSON.stringify([identity, hashes, input])))), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const saved = memory.current.get(identity) ?? snapshot.personalInspections?.[index];
      if (saved && saved.version === version && saved.key === key && !saved.error) {
        update({ state: "done", findings: saved.findings, followUp: saved.followUp, coverageNotes: saved.coverageNotes });
        return;
      }
      const context = snapshot.analysis && buildPersonalFlowContext(snapshot.analysis.graph, input.journey, snapshot.analysis.status);
      const cancellation = await inspectCancellationControls(snapshot, input.journey, hashes, context);
      const signals = [...rules, ...inspectJourneyConditions(input.journey, hashes), ...cancellation.findings];
      const { pages, excerptLimits } = inspectionPages(input, new Map(hashes.map(({ file, source }) => [file, source])), signals);
      const response = await fetch("/api/inspection/personal", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, signals, pages, context }), signal: AbortSignal.timeout(62_000) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "흐름 검사를 마치지 못했어요. 다시 검사해 주세요.");
      const decision = adjudicatePersonalFlow(payload.result, input.journey, hashes, signals, payload.caseIds ?? [], context, input.sources);
      const followUp = [...new Set([...decision.followUp, ...cancellation.unresolved])];
      const coverageNotes = [...new Set([...decision.coverageNotes, ...excerptLimits])];
      const result = { version: payload.version, key, findings: decision.findings, followUp, coverageNotes };
      memory.current.set(identity, result);
      void updateProjectRecord(snapshot.project.id, (saved) => ({
        ...saved, personalInspections: { ...saved.personalInspections, [index]: result },
      }), account).catch(() => {});
      update({ state: "done", findings: result.findings, followUp, coverageNotes });
    } catch (error) {
      update({ state: "failed", findings: [], error: error instanceof Error ? error.message : "흐름 검사를 마치지 못했어요. 다시 검사해 주세요." });
    } finally { pending.current.delete(identity); }
  }

  useEffect(() => {
    if (auto && identity && entries[identity]?.state !== "failed") void run();
    // A changed flow/source identity starts a new independent request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, auto]);
  const saved = index === null ? undefined : record.personalInspections?.[index];
  const initial: Attempt | undefined = saved?.version?.startsWith(personalCriteriaVersion + ":") && !saved.error
    ? { state: "done", findings: saved.findings, followUp: saved.followUp, coverageNotes: saved.coverageNotes }
    : auto && identity ? { state: "running", findings: [] } : undefined;
  return { attempt: entries[identity] ?? initial, retry: () => {
    if (index === null || pending.current.has(identity)) return;
    update({ state: "running", findings: [] });
    void run();
  } };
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
      <dt>검사 방법</dt><dd>{audit.contributions.map((source) => source === "static" ? "코드 규칙" : "AI 검토").join(" + ")}</dd>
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

function warningsFirst(findings: readonly PersonalFinding[]) {
  return [...findings].sort((a, b) => Number(b.severity === "red") - Number(a.severity === "red"));
}

type FindingScope = "project" | "page";

export function PersonalDetails({ right, studio, team, record, screen, attempt, limitations = [], retry,
  projectFindings, scope = "project", onScopeChange, onBack }: {
  right?: boolean; studio?: boolean; team?: boolean; record?: SavedProject; screen?: ScreenId;
  attempt?: Attempt; limitations?: string[]; retry?: () => void;
  projectFindings?: PersonalFinding[]; scope?: FindingScope; onScopeChange?: (scope: FindingScope) => void; onBack?: () => void;
}) {
  const review = usePersonalReview();
  const item = review?.selected;
  const inspector = useRef<HTMLElement>(null);
  const listScroll = useRef(0);
  const openedFromList = useRef<string | undefined>(undefined);
  const lastDetail = useRef<string | undefined>(undefined);
  const selectedId = item?.id;
  useLayoutEffect(() => {
    const panel = inspector.current;
    if (!studio || !panel || selectedId === lastDetail.current) return;
    if (selectedId) {
      panel.scrollTop = 0;
      if (openedFromList.current) panel.querySelector<HTMLElement>("[data-drawer-heading]")?.focus({ preventScroll: true });
    } else {
      panel.scrollTop = listScroll.current;
      const previousButton = Array.from(panel.querySelectorAll<HTMLButtonElement>("[data-result-id]"))
        .find((button) => button.dataset.resultId === openedFromList.current);
      (previousButton ?? panel.querySelector<HTMLElement>("[data-drawer-heading]"))?.focus({ preventScroll: true });
      openedFromList.current = undefined;
    }
    lastDetail.current = selectedId;
  }, [selectedId, studio]);
  if (!studio) {
    if (!item) return right ? <aside className="rail-section"><p>마커를 누르면 어떤 점을 살펴보면 좋을지 볼 수 있어요.</p></aside> : null;
    if (right) return <aside className="rail-section"><h2>이렇게 살펴보세요</h2><p>{item.check}</p></aside>;
    return <section className="rail-section" aria-label="선택한 발견 설명"><h3>{item.title}</h3><p>{item.fact}</p>
      {!!item.steps?.length && <ol>{item.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}<FindingEvidence item={item} />
    </section>;
  }
  if (!item) {
    const page = record?.project.screens.find(({ id }) => id === screen);
    const all = warningsFirst(projectFindings ?? review?.findings ?? []);
    const pageItems = screen ? all.filter((finding) => finding.screen === screen) : [];
    const visible = scope === "page" ? pageItems : all;
    const red = visible.filter(({ severity }) => severity === "red").length;
    const done = attempt?.state === "done";
    const limited = limitations.length > 0;
    return <section key="list" ref={inspector} className={styles.inspector} aria-label="검사 결과 목록"
      onScroll={(event) => { listScroll.current = event.currentTarget.scrollTop; }}>
      <header className={styles.inspectorTitle}>
        <h3 data-drawer-heading tabIndex={-1}>발견한 항목</h3>
        <div className={styles.scopePicker} role="group" aria-label="결과 범위">
          {(["project", "page"] as const).map((value) => {
            const label = value === "project" ? "프로젝트 전체" : "현재 페이지";
            const count = value === "project" ? all.length : pageItems.length;
            return <button type="button" key={value} aria-label={label} aria-description={`발견 ${count}건`} aria-pressed={scope === value}
              onClick={() => onScopeChange?.(value)}>{label} <span>{count}</span></button>;
          })}
        </div>
        {scope === "page" && page && <p className={styles.filePath}><FileCode2 aria-hidden="true" size={13} />{page.title}</p>}
      </header>
      <section className={styles.detailBlock}>
        <p className={styles.progress} role="status" data-state={limited && done ? "limited" : attempt?.state}>
          {inspectionStatusLabel(attempt?.state, limited)}</p>
        {visible.length > 0 && <dl className={styles.totals} aria-label="심각도별 발견 수">
          <div><dt><span data-tone="red" />경고</dt><dd>{red}</dd></div>
          <div><dt><span data-tone="yellow" />주의</dt><dd>{visible.length - red}</dd></div>
        </dl>}
        {!visible.length && (done ? <p>{scope === "page" ? "이 페이지" : "이 프로젝트"}에서 발견한 항목이 없어요.</p>
          : attempt?.state === "running" ? <p>확인한 항목이 있으면 여기에 표시할게요.</p> : null)}
        {attempt?.state === "failed" && <><p>{attempt.error || "검사 결과를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요."}</p>
          {retry && <button type="button" className={styles.action} onClick={retry}><RotateCw size={14} />다시 검사</button>}</>}
        {!!visible.length && review && <ul className={styles.resultList}>{visible.map((finding) => <li key={finding.id}>
          <button type="button" className={styles.jump} data-result-id={finding.id} onClick={() => {
            openedFromList.current = finding.id;
            review.pick(finding);
          }}>
            <span className={styles.severityLabel} data-tone={finding.severity}>{finding.severity === "red" ? "경고" : "주의"}</span>
            <span className={styles.pageLabel}>{finding.title}<small>{finding.file ?? record?.project.screens.find(({ id }) => id === finding.screen)?.title ?? "프로젝트 흐름"}</small></span>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </li>)}</ul>}
        {limited && done && <details className={styles.limits}>
          <summary>이 검사에서 확인하지 못한 내용 · {limitations.length}건</summary>
          <ul>{limitations.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </details>}
      </section>
    </section>;
  }
  return <section key="detail" ref={inspector} className={`${styles.inspector} ${team ? "team-finding-detail" : ""}`} aria-label="선택한 발견 설명">
    {onBack && <button type="button" className={styles.back} onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />목록으로 돌아가기</button>}
    <header className={styles.inspectorTitle}>
      <span className={styles.severityLabel} data-tone={item.severity}>{item.severity === "red" ? "경고" : "주의"}</span>
      <h3 data-drawer-heading tabIndex={-1}>{item.title}</h3>
      {item.file && <p className={styles.filePath}><FileCode2 aria-hidden="true" size={13} />{item.file}</p>}
    </header>
    <section className={styles.detailBlock}><h4>화면에서 찾은 점</h4><p>{item.fact}</p></section>
    <section className={styles.detailBlock}><h4>이렇게 살펴보세요</h4><p>{item.check}</p>
      {review.revisions && <FindingRevisionTrigger className={styles.action} item={item} controls={review.revisions}
        select={() => review.pick(item)}><ScanLine size={15} aria-hidden="true" />수정안 비교<ArrowRight size={14} aria-hidden="true" /></FindingRevisionTrigger>}
    </section>
    {!!item.steps?.length && <section className={styles.detailBlock}><h4>검토 순서</h4>
      <ol>{item.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section>}
    <FindingEvidence item={item} />
  </section>;
}

function ScopeNotes({ groups, field, title }: {
  groups: readonly { name: string; items: string[]; coverageNotes?: string[] }[];
  field: "items" | "coverageNotes";
  title: string;
}) {
  const notes = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const raw of group[field] ?? []) {
      const note = raw.trim();
      if (!note) continue;
      const scopes = notes.get(note) ?? new Set<string>();
      scopes.add(group.name);
      notes.set(note, scopes);
    }
  }
  if (!notes.size) return null;
  return <details>
    <summary>{title} · {notes.size}건</summary>
    <ul>{Array.from(notes, ([note, scopes]) => <li key={note}>
      {groups.length > 1 && <strong>{Array.from(scopes).join(" · ")} · </strong>}{note}
    </li>)}</ul>
  </details>;
}

export function PersonalNavigation({ record, report, index, choose, screen, pickScreen, attempt, retry, collapsed, detailsInPanel = false }: {
  record: SavedProject; report?: PersonalImportReview; index: number | null; choose: (index: number | null) => void; screen: ScreenId; pickScreen: (id: ScreenId) => void;
  attempt?: Attempt; retry: () => void; collapsed?: boolean; detailsInPanel?: boolean;
}) {
  const review = usePersonalReview();
  const journeys = record.analysis?.journeys ?? [];
  const limitations = report?.limitations?.filter((item) => index === null || item.index === index) ??
    (attempt ? [{ index: index ?? 0, name: journeys[index ?? 0]?.name ?? "흐름 검사",
      items: attempt.followUp ?? [], coverageNotes: attempt.coverageNotes }] : []);
  const navigation = (report?.navigation ?? []).filter((item) => index === null || item.index === index);
  const decisions = (report?.decisions ?? []).filter((item) => index === null || item.index === index);
  const criterion = !record.project.figma && report && <p>{report.criterionVersion
    ? `판정 기준 ${report.criterionVersion}` : "이전 기준으로 저장된 결과"}</p>;
  const steps = index === null ? record.project.screens.map(({ id, title }) => ({ screen: id, label: title })) : journeys[index]?.steps ?? [];
  const paths = new Map(record.analysis?.graph.screens.map(({ id, path }) => [id, path]));
  const zip = !record.project.figma;
  const findings = warningsFirst(review?.findings ?? []);
  const findingCount = findings.length;
  const hasHistory = !!(criterion || navigation.length || decisions.length || (index === null && report?.excluded?.length)
    || limitations.some(({ coverageNotes }) => coverageNotes?.length));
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
      {zip && attempt?.state !== "done" && <p className={styles.progress} role="status" data-state={attempt?.state}>
        {inspectionStatusLabel(attempt?.state, false)}</p>}
      {attempt?.state === "failed" && <><p className={styles.note}>{attempt.error || "검사 결과를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요."}</p>
        <button className={styles.action} type="button" onClick={retry}><RotateCw size={14} />다시 검사</button></>}
      {zip && !findingCount && attempt?.state === "done" && <p className={styles.note} role="status">
        검사한 코드에서 다크패턴을 찾지 못했어요.</p>}
      <div className={styles.findings}>{review && findings.map((item) => {
        const label = <><span className={styles.severityMark} data-tone={item.severity} aria-hidden="true">{item.severity === "red" ? "!" : "?"}</span>
          <span>{item.title}</span><ChevronRight className={styles.chevron} aria-hidden="true" size={13} /></>;
        const props = { className: `${styles.row} nav-item studio-finding`, "aria-pressed": review.selected?.id === item.id };
        return review.revisions ? <FindingRevisionTrigger key={item.id} {...props} item={item} controls={review.revisions}
          select={() => review.pick(item)}>{label}</FindingRevisionTrigger> :
          <button type="button" key={item.id} {...props} onClick={() => review.pick(item)}>{label}</button>;
      })}</div>
      <div className={styles.audit}>
        <ScopeNotes groups={limitations} field="items" title="직접 살펴볼 내용" />
        {hasHistory && <details>
          <summary>검사 기록 보기</summary>
          {criterion}
          <ScopeNotes groups={limitations} field="coverageNotes" title="자동 검사 범위" />
          {!!navigation.length && <details>
            <summary>코드에서 확인한 해지 동선</summary>
            <ul>{navigation.map(({ file, action, destination, outcome, alternative, incomplete, evidence }, i) =>
              <li key={i}>{file} · {action} → {destination} ({evidence}) · {outcome === "redirect" ? "해지 선택과 목적지가 다름" : "완료 화면 연결"}
                {alternative ? " · 코드에 있는 다른 완료 화면 경로 " + alternative : outcome === "redirect" ? " · 확인한 범위에서 직접 완료하는 대체 버튼을 찾지 못함" : ""}
                {incomplete && " · 일부 경로 미확인"}</li>)}</ul>
            <p>해지가 실제로 처리됐는지는 계정의 구독 상태와 청구 내역에서 확인해 주세요.</p>
          </details>}
          {index === null && !!report?.excluded?.length && <details>
            <summary>검토 제외 · {report.excluded.length}건</summary>
            <ul>{report.excluded.map(({ file, reason }, i) =>
              <li key={i}>{file} · {reason}</li>)}</ul>
          </details>}
          {!!decisions.length && <details>
            <summary>유형별 판단 근거</summary>
            {decisions.map(({ index: scope, entries, initialCaseIds, comparedCaseIds, discardedObservations, coverage }) =>
              <div key={scope}>
                <strong>{journeys[scope]?.name ?? "개별 페이지 검사"} · {coverage === "limited" ? "일부 근거만 확인했어요" : "검사 근거를 확인했어요"}</strong>
                {!!initialCaseIds.length && <p>처음 참고한 사례 · {initialCaseIds.join(", ")}</p>}
                {comparedCaseIds.some((id) => !initialCaseIds.includes(id)) &&
                  <p>추가로 살펴본 사례 · {comparedCaseIds.filter((id) => !initialCaseIds.includes(id)).join(", ")}</p>}
                {!!discardedObservations && <p>인용 또는 기준 ID 검증을 통과하지 못한 관찰 {discardedObservations}건</p>}
                <ul>{entries.map(({ disposition, fact, ruleId, reason }, i) => <li key={i}>
                  {disposition === "finding" ? "발견" : disposition === "excluded" ? "제외" : "추가 확인"} · {ruleId && ruleId + " · "}{fact} · {reason}
                </li>)}</ul>
              </div>)}
          </details>}
        </details>}
      </div>
      {record.project.figma?.status === "unavailable" && <p role="status">Figma 분석 결과를 받지 못했습니다.</p>}
    </section>
    {!zip && !detailsInPanel && <PersonalDetails />}
  </aside>;
}
