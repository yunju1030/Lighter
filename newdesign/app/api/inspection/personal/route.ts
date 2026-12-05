import { boundedJson } from "../../../../lib/server/bounded-json";
import { object, readInspectionRequest } from "../../../../lib/server/inspection-request";
import { configuredPersonalInspectionModel, InspectionModelError } from "../../../../lib/server/inspection-model";
import { runFlowInspection } from "../../../../lib/server/inspection-agent";
import { personalEvidence, personalEvidenceVersion } from "../../../../lib/server/personal-evidence";
import { reviewCriteria } from "../../../../../server/review-criteria";
import { basename, dirname } from "node:path";
import { personalType, personalTypes, personalCriteriaVersion } from "../../../../lib/personal-criteria";
import { flowBehavior, type PersonalFlowContext } from "../../../../lib/personal-flow-context";
import { isPrivateSource } from "../../../../lib/journey-analysis";
import { redactEvidence } from "../../../../lib/server/journey-ai";

export const runtime = "nodejs";
const path = (value: unknown) => typeof value === "string" && !isPrivateSource(value) &&
  !/[\\:]/.test(value) && /\.(?:html?|m?js|cjs)$/i.test(value) ? redactEvidence(value) : "";

function readContext(value: unknown, files: Set<string>): PersonalFlowContext | undefined {
  if (!object(value) || !Array.isArray(value.steps)) return;
  const clean = (value: unknown) => typeof value === "string" ? redactEvidence(value) : "";
  type ContextStep = PersonalFlowContext["steps"][number];
  const inList = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.find((item) => item === value) ?? fallback;
  const roles = ["cancel-completion-ui", "plan-selection", "cancellation-step", "checkout", "signup", "account", "unspecified"] as const;
  const edges = (value: unknown, file: string, incoming: boolean): ContextStep["choices"] => Array.isArray(value) ? value.slice(0, 12).flatMap((edge) => {
    if (!object(edge) || !object(edge.evidence) || !Number.isSafeInteger(edge.evidence.line) || Number(edge.evidence.line) <= 0 ||
      !path(edge.evidence.file) || !path(edge.from) || (incoming ? edge.to !== file : edge.from !== file)) return [];
    const back = edge.returnPath;
    const returnPath = object(back) && path(back.file) && Number.isSafeInteger(back.line) && Number(back.line) > 0
      ? { id: clean(back.id), trigger: clean(back.trigger), file: path(back.file), line: Number(back.line) } : undefined;
    return [{ id: clean(edge.id), trigger: clean(edge.trigger), from: path(edge.from), to: path(edge.to) || undefined,
      targetRole: inList(edge.targetRole, roles, "unspecified"), state: clean(edge.state), condition: clean(edge.condition),
      role: inList(edge.role, ["back", "branch", "forward", "menu"] as const, "forward"),
      kind: inList(edge.kind, ["html", "script"] as const, "html"),
      evidence: { file: path(edge.evidence.file), line: Number(edge.evidence.line) }, returnPath }];
  }) : [];
  return { grouping: value.grouping === "ai" ? "ai" : "code", steps: value.steps.slice(0, 24).flatMap((step): ContextStep[] => {
    if (!object(step) || typeof step.file !== "string" || !files.has(step.file)) return [];
    return [{ file: step.file, purpose: inList(step.purpose, ["cancel", "signup", "purchase", "infer-from-evidence"] as const, "infer-from-evidence"),
      roleHint: inList(step.roleHint, roles, "unspecified"), heading: clean(step.heading), incoming: edges(step.incoming, step.file, true),
      choices: edges(step.choices, step.file, false), truncated: step.truncated === true }];
  }) };
}

export function GET() {
  try { return Response.json({ version: personalEvidenceVersion() }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "SQLite 검사 근거를 열지 못했습니다." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const body = await boundedJson(request, 450_000) as { input?: unknown; signals?: unknown[]; pages?: unknown[]; context?: unknown } | null;
  const input = readInspectionRequest(body?.input, 1);
  if (!input) return Response.json({ error: "선택한 흐름을 읽을 수 없습니다." }, { status: 400 });
  let caseIds: string[] = [];
  const started = Date.now();
  const requestId = crypto.randomUUID();
  const independent = input.journey.name === "개별 페이지 검사" && !input.sources.length &&
    !input.journey.transitions.length && !input.journey.branches.length;
  let phase = "sqlite";
  let round = 0;
  let tools = 0;
  let stage = "SQLite 근거 조회";
  try {
    const version = personalEvidenceVersion();
    const files = new Set(input.journey.steps.map(({ file }) => file));
    const context = readContext(body?.context, files);
    const pages = Array.isArray(body?.pages) ? body.pages.slice(0, 24).flatMap((page) => {
      if (!object(page) || typeof page.file !== "string" || !files.has(page.file) || !Array.isArray(page.lines)) return [];
      const lines = (page.lines as unknown[]).slice(0, 32).flatMap((line) =>
        object(line) && typeof line.line === "number" && Number.isSafeInteger(line.line) && line.line > 0 && typeof line.text === "string"
          ? [{ line: line.line, text: line.text.slice(0, 300) }] : []);
      return [{ file: page.file, lines }];
    }) : [];
    if (independent && input.journey.steps.some(({ file }) => !pages.some((page) => page.file === file && page.lines.length))) {
      console.warn("[personal inspection failure]", { requestId, scope: "individual", index: input.journey.index,
        pages: input.journey.steps.length, phase: "page_input", code: "missing_excerpts" });
      return Response.json({ error: "개별 페이지의 검사 근거를 읽지 못했습니다.", code: "missing_excerpts", requestId }, { status: 422 });
    }
    const observations = Array.isArray(body?.signals) ? body.signals.slice(0, 24).flatMap((item) => {
      if (!item || typeof item !== "object" || !("title" in item) || !("fact" in item) ||
        typeof item.title !== "string" || typeof item.fact !== "string") return [];
      return [{ title: item.title.slice(0, 80), fact: item.fact.slice(0, 450) }];
    }) : [];
    const behavior = [flowBehavior(context), input.journey.name, ...observations.map(({ fact }) => fact),
      ...[...input.journey.transitions, ...input.journey.branches].flatMap(({ trigger, condition }) => [trigger, condition]),
      ...input.sources.flatMap(({ excerpts }) => excerpts.flatMap(({ lines }) => lines.map(({ text }) => text))),
      ...pages.flatMap(({ lines }) => lines.map(({ text }) => text))].join(" ");
    const evidence = personalEvidence([...new Set(observations.map(({ title }) => title))].slice(0, 8), behavior);
    caseIds = evidence.cases.map((item) => (item as { id: string }).id);
    phase = "criteria";
    stage = "판정 기준 읽기";
    const base = basename(process.cwd()) === "newdesign" ? dirname(process.cwd()) : process.cwd();
    const criteria = await reviewCriteria(base);
    const official = criteria.entries.map((entry) => {
      const source = { id: "official:" + entry.id, type: "project_criteria", title: "LIGHTER 다크패턴 판정기준표",
        url: "", locator: entry.number, ingestionStatus: "project_reference" };
      return { ruleId: "official:" + entry.id, title: entry.title, displayClass: entry.category, sources: [source],
        checks: [{ id: source.id + ":required", checkType: "applicability", logic: entry.required,
          requiredEvidence: entry.confirmation, source }],
        exceptions: [], reviewLimits: entry.exception, cases: [] };
    });
    stage = "AI 검사";
    phase = "configuration";
    const { result, comparedCaseIds, discardedObservations } = await runFlowInspection(input, configuredPersonalInspectionModel(), request.signal, {
      ...evidence, rules: [...evidence.rules, ...official], observations,
      criteria: { version: personalCriteriaVersion, workbook: personalTypes, official: criteria,
        colorPolicy: "사례의 색은 원본 라벨이다. 새 화면 판정은 관찰과 적용 조건으로만 한다. 가격·종료 조건이 불명확한 타이머만으로 거짓 할인을 확정하지 않는다." },
      pages,
      context,
      directPages: independent,
      onPhase: (next, count, calls) => { phase = next; round = count; tools = calls; },
      search: (query, ruleIds) => personalEvidence(ruleIds.flatMap((id) => {
        const type = personalType(id);
        return type ? [type.name] : [];
      }), query || behavior),
    });
    // A successful request can have coverage gaps. Older import tabs also rely
    // on result.status to decide whether they can save and open the studio.
    return Response.json({ version, result: { ...result, status: "complete", coverage: result.status === "complete" && !result.missing.length ? "complete" : "limited" },
      caseIds: comparedCaseIds, initialCaseIds: caseIds, discardedObservations, requestId, toolCalls: tools });
  } catch (error) {
    const code = error instanceof InspectionModelError ? error.code
      : error instanceof Error && error.name === "TimeoutError" ? "timeout"
      : request.signal.aborted ? "client_aborted" : "unexpected";
    console.warn("[personal inspection failure]", { requestId, scope: independent ? "individual" : "journey",
      index: input.journey.index, pages: input.journey.steps.length, phase, round, tools, code,
      upstreamStatus: error instanceof InspectionModelError ? error.status : undefined,
      caseCount: caseIds.length, elapsedMs: Date.now() - started });
    const detail = error instanceof InspectionModelError ? " " + error.message
      : code === "timeout" ? " AI 응답 제한 시간을 초과했습니다." : "";
    return Response.json({ error: `${stage} 단계에 실패했습니다.${detail}`, caseIds, code, requestId }, { status: 502 });
  }
}
