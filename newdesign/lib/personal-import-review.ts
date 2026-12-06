import { buildInspectionInput, type InspectionInput } from "./inspection-input";
import type { SavedProject } from "./import-project";
import { privatePath } from "./import-project";
import { adjudicatePersonalFlow, inspectCancellationControls, inspectJourneyConditions, inspectPersonalPages, type PersonalFinding, type PersonalImportReview } from "./personal-inspection";
import { inspectionPageLines } from "./inspection-page-lines";
import { personalCriteriaVersion } from "./personal-criteria";
import { buildPersonalFlowContext, cancellationChecks, cancellationRoutes } from "./personal-flow-context";

export function personalImportMessage(names: string[]) {
  if (!names.length) return "페이지 구성을 확인했어요. 이제 각 화면에서 다크패턴을 살펴볼게요.";
  const label = names.length === 1 ? names[0] : names.length === 2 ? names.join("과 ") : `${names[0]} 등 총 ${names.length}개 흐름`;
  return `${label}을 찾았어요. 이제 각 화면과 단계 사이에 다크패턴이 있는지 살펴볼게요.`;
}

export type PersonalImportCheckpoint = {
  completed: Map<number, PersonalFinding[]>;
  limitations: Map<number, NonNullable<PersonalImportReview["limitations"]>[number]>;
  version?: string;
  local?: Awaited<ReturnType<typeof inspectPersonalPages>>;
  excluded?: Map<number, NonNullable<PersonalImportReview["excluded"]>>;
  navigation?: Map<number, NonNullable<PersonalImportReview["navigation"]>>;
  decisions?: Map<number, NonNullable<PersonalImportReview["decisions"]>[number]>;
};

type ScopeBody = { input: InspectionInput; signals: PersonalFinding[]; pages: { file: string; lines: { line: number; text: string }[] }[]; context?: ReturnType<typeof buildPersonalFlowContext> };
type InspectionService = {
  version(): Promise<string>;
  inspect(body: ScopeBody): Promise<Response>;
};

const browserInspection: InspectionService = {
  async version() {
    const config = await fetch("/api/inspection/personal", { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .catch(() => { throw new Error("검사 기준을 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요."); });
    if (!config.ok) throw new Error("지금은 검사 기준을 불러올 수 없어요. 잠시 후 다시 시도해 주세요.");
    return (await config.json()).version;
  },
  inspect(body) {
    return fetch("/api/inspection/personal", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(65_000),
    });
  },
};

export function inspectionPages(input: InspectionInput, html: Map<string, string>, signals: PersonalFinding[]) {
  const excerptLimits: string[] = [];
  const evidence = signals.flatMap((signal) => signal.audit?.evidence ?? []);
  const pages = input.journey.steps.map(({ file }) => {
    const source = html.get(file);
    if (source === undefined) throw new Error(`페이지 검사 근거를 읽지 못했습니다. (${file})`);
    const requiredLines = evidence.filter((item) => item.file === file).map((item) => item.line);
    const offsets = signals.flatMap(item => item.file === file && item.offset !== undefined ? [item.offset] : []);
    const { lines, truncated } = inspectionPageLines(source, requiredLines, offsets);
    if (truncated || !lines.length) excerptLimits.push(`${file} · 전체 코드 중 화면 요소와 관련된 부분을 발췌해서 살펴봤어요.`);
    return { file, lines };
  });
  return { pages, excerptLimits };
}

export async function inspectPersonalImport(record: SavedProject, checkpoint: PersonalImportCheckpoint): Promise<PersonalImportReview> {
  const scopes = inspectImportScopes(record, checkpoint, browserInspection);
  let scope = await scopes.next();
  while (!scope.done) scope = await scopes.next();
  return scope.value;
}

export async function* inspectImportScopes(record: SavedProject, checkpoint: PersonalImportCheckpoint,
  service: InspectionService): AsyncGenerator<number, PersonalImportReview> {
  const journeys = record.analysis?.journeys ?? [];
  const covered = new Set(journeys.flatMap(({ steps }) => steps.map(({ screen }) => screen)));
  const pages = new Map(record.project.pages.map((page) => [page.id, page]));
  const files = new Map(record.project.files.map((file) => [file.id, file]));
  const outside = record.project.screens.filter(({ id }) => !covered.has(id)).map((screen) => {
    const page = pages.get(screen.pageId);
    const file = page && files.get(page.entryFileId);
    if (!file || privatePath(file.path) || privatePath(file.originalPath ?? file.path)) {
      throw new Error("검사할 페이지 소스를 안전하게 읽을 수 없습니다.");
    }
    return { screen: screen.id, label: screen.title.slice(0, 160), file: file.path };
  });
  const scopes: (() => Promise<InspectionInput | null>)[] = journeys.map((_, index) =>
    () => buildInspectionInput(record, { index }, true));
  for (let start = 0; start < outside.length; start += 6) {
    const index = scopes.length;
    const steps = outside.slice(start, start + 6);
    scopes.push(async () => ({
      projectId: record.project.id,
      journey: { index, name: "개별 페이지 검사", steps, transitions: [], branches: [] },
      sources: [],
    }));
  }
  const { completed, limitations } = checkpoint;
  const excluded = checkpoint.excluded ??= new Map();
  const navigation = checkpoint.navigation ??= new Map();
  const decisions = checkpoint.decisions ??= new Map();
  const current = await service.version();
  if (checkpoint.version !== current) {
    completed.clear();
    limitations.clear();
    excluded.clear();
    navigation.clear();
    decisions.clear();
  }
  checkpoint.version = current;
  const local = checkpoint.local ??= await inspectPersonalPages(record, null);
  const html = new Map(local.hashes.map(({ file, source }) => [file, source]));
  if (!scopes.length) throw new Error("검사할 페이지 또는 흐름을 찾지 못했습니다.");

  for (const [index, scope] of scopes.entries()) {
    if (completed.has(index)) continue;
    const input = await scope();
    if (!input) throw new Error("흐름 검사 입력을 읽지 못했습니다.");
    const context = record.analysis && buildPersonalFlowContext(record.analysis.graph, input.journey, record.analysis.status);
    const screens = new Set(input.journey.steps.map(({ screen }) => screen));
    const scopedSources = local.hashes.filter(({ screen }) => screens.has(screen));
    const conditions = inspectJourneyConditions(input.journey, scopedSources);
    const cancellation = await inspectCancellationControls(record, input.journey, scopedSources, context);
    const signals = [...local.findings.filter(({ screen }) => screen && screens.has(screen)), ...conditions, ...cancellation.findings];
    const { pages, excerptLimits } = inspectionPages(input, html, signals);
    const response = await service.inspect({ input, signals, pages, context }).catch(() => { throw new Error(`${input.journey.name} 검사 요청에 실패했습니다.`); });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${input.journey.name} · ${payload?.error || "다크패턴 검사에 실패했습니다."}`);
    if (!payload?.result || !Array.isArray(payload.result.missing) || !Array.isArray(payload.result.observations)) {
      throw new Error(`${input.journey.name} · 검사 서버의 응답을 읽지 못했습니다.`);
    }
    const compared = Array.isArray(payload.caseIds) ? payload.caseIds.filter((id: unknown): id is string => typeof id === "string") : [];
    const decision = adjudicatePersonalFlow(payload.result, input.journey, scopedSources, signals, compared, context, input.sources);
    excluded.set(index, decision.excluded);
    navigation.set(index, cancellationRoutes(context).map(({ step, edge, alternatives, outcome, incomplete }) => ({
      index, file: step.file, action: edge.trigger, destination: edge.to!, outcome, incomplete,
      alternative: alternatives.map(({ trigger, to }) => trigger + " → " + to).join(", "),
      evidence: edge.evidence.file + ":" + edge.evidence.line,
    })));
    decisions.set(index, { index, coverage: payload.result.coverage === "complete" ? "complete" : "limited",
      initialCaseIds: Array.isArray(payload.initialCaseIds) ? payload.initialCaseIds.filter((id: unknown) => typeof id === "string") : [],
      comparedCaseIds: compared, discardedObservations: Number.isSafeInteger(payload.discardedObservations) ? payload.discardedObservations : 0,
      entries: decision.decisions });
    const contextLimits = context?.steps.filter(({ truncated }) => truncated).map(({ file }) =>
      file + " · 이 화면의 진입 경로 또는 선택지 일부는 검사 입력 한도를 초과했습니다.") ?? [];
    const navigationChecks = cancellationChecks(context).filter((item) =>
      !cancellation.findings.some(({ audit }) => audit?.evidence.some(({ file, line }) => item.includes("(" + file + ":" + line + ")"))));
    const localNotes = local.unresolved.filter(item => screens.has(item.screen));
    const reviewedTargets = [...decision.findings, ...decision.excluded];
    const openQuestions = localNotes.filter(item => !item.coverage && !(item.offset !== undefined && item.title &&
      reviewedTargets.some(target => target.file === item.file && target.offset === item.offset && target.title === item.title)));
    const followUp = [...new Set([...decision.followUp, ...navigationChecks, ...cancellation.unresolved,
      ...openQuestions.map(item => item.item)])];
    const coverageNotes = [...new Set([...decision.coverageNotes, ...contextLimits, ...excerptLimits, ...localNotes.filter(item => item.coverage).map(item => item.item)])];
    if (payload.result.coverage === "limited" && !followUp.length && !coverageNotes.length) {
      coverageNotes.push("제공된 코드로 살펴볼 수 있는 범위까지만 검사했어요.");
    }
    if (followUp.length || coverageNotes.length) limitations.set(index,
      { name: input.journey.name, index, items: followUp, ...(coverageNotes.length ? { coverageNotes } : {}) });
    completed.set(index, decision.findings);
    if (index + 1 < scopes.length) yield index;
  }

  const findings = [...completed.values()].flat();
  const unique = new Map<string, PersonalFinding>();
  const aliases = new Map<string, string>();
  for (const item of findings) {
    const key = item.screen && item.offset !== undefined ? JSON.stringify([item.screen, item.offset, item.title])
      : JSON.stringify([item.title, item.fact, item.steps]);
    const previous = unique.get(key);
    if (previous) {
      aliases.set(item.id, previous.id);
      if (previous.audit && item.audit) {
        const stronger = previous.severity === "yellow" && item.severity === "red" ? item : previous;
        const first = previous.audit;
        const next = item.audit;
        const distinct = <T,>(values: T[]) => [...new Set(values)];
        unique.set(key, { ...stronger, id: previous.id, audit: { ...stronger.audit!,
          contributions: distinct([...first.contributions, ...next.contributions]),
          evidence: [...new Map([...first.evidence, ...next.evidence].map((evidence) => [JSON.stringify(evidence), evidence])).values()],
          comparedCaseIds: distinct([...first.comparedCaseIds, ...next.comparedCaseIds]),
          citedCaseIds: distinct([...first.citedCaseIds, ...next.citedCaseIds]),
          ruleIds: distinct([...first.ruleIds, ...next.ruleIds]),
        } });
      }
    }
    else unique.set(key, item);
  }
  return {
    findings: [...unique.values()],
    criterionVersion: personalCriteriaVersion,
    evidenceVersion: current,
    navigation: [...navigation.values()].flat(),
    decisions: [...decisions.values()],
    excluded: [...new Map([...local.excluded, ...[...excluded.values()].flat()].map((item) => [JSON.stringify(item), item])).values()],
    limitations: [...limitations.values()],
    flows: journeys.map(({ steps }, index) => {
      const screens = new Set(steps.map(({ screen }) => screen));
      const ids = new Set((completed.get(index) ?? []).map(({ id }) => aliases.get(id) ?? id));
      return [...unique.values()].filter(({ id, screen }) => ids.has(id) || (screen && screens.has(screen)));
    }),
  };
}
