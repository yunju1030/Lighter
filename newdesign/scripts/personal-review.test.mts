import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";
import type { InspectionObservation } from "../lib/inspection-result.ts";
import { BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
import { cancellationFixture, fixtures, legacyFixtureResults } from "./personal-review-fixtures.mts";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return next(specifier, { ...context, conditions: [...context.conditions, "react-server"] });
    if (specifier.startsWith(".") && context.parentURL) {
      const candidate = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".ts") && url.includes("/lib/server/")) return {
      format: "module", source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" }), shortCircuit: true,
    };
    if (url.endsWith(".json") && url.startsWith("file:")) return {
      format: "module", source: "export default " + readFileSync(new URL(url), "utf8"), shortCircuit: true,
    };
    return next(url, context);
  },
});
const { readProject } = await import("../lib/import-project.ts");
const { inspectPersonalPages, inspectJourneyConditions, inspectCancellationControls, adjudicatePersonalFlow } = await import("../lib/personal-inspection.ts");
const { rankCases } = await import("../lib/case-ranking.ts");
const { analyzeProject } = await import("../lib/analyze-project.ts");
const { buildInspectionInput } = await import("../lib/inspection-input.ts");
const { inspectImportScopes } = await import("../lib/personal-import-review.ts");
const { inspectionPageLines } = await import("../lib/inspection-page-lines.ts");
const { proposeFindingRevision } = await import("../lib/finding-revision.ts");
const { previewReviewRevision, stageReviewRevision, restoreAppliedEdit } = await import("../lib/project-edits.ts");
const { buildPersonalFlowContext, cancellationChecks, citesDirectCancellationOnly, flowBehavior } = await import("../lib/personal-flow-context.ts");
const examples = JSON.parse(readFileSync(new URL("../data/pattern-cases.json", import.meta.url), "utf8")) as
  { id: string; type: string; typeId: string; summary: string; color: string }[];

async function record(pages: Record<string, string>) {
  const zip = new ZipWriter(new BlobWriter("application/zip"));
  for (const [key, value] of Object.entries(pages)) await zip.add(key, new TextReader(value));
  const draft = await readProject(new File([await zip.close()], "fixture.zip"), () => {});
  return { ...draft, openedAt: 0, lastScreen: draft.project.screens[0].id };
}

test("paid-option revision changes the working checkout defaults, then restores the archived bytes on undo", async () => {
  const bytes = readFileSync(new URL("../../public/samples/afternoon-shop.zip", import.meta.url));
  const draft = await readProject(new File([bytes], "afternoon-shop.zip"), () => {});
  const saved = { ...draft, openedAt: 0, lastScreen: draft.project.screens[0].id };
  const finding = (await inspectPersonalPages(saved, null)).findings.find((f) => f.audit?.ruleIds.includes("static:3"))!;
  assert.ok(finding);
  const signal = new AbortController().signal;
  const answer = await proposeFindingRevision(saved, finding, signal);
  assert.equal(answer.kind, "revision");
  if (answer.kind !== "revision") return;
  const { revision } = answer;
  assert.match(revision.itemId, /^review:[0-9a-f]{64}$/);
  assert.equal(revision.edits.length, 4);
  const paraphrased = { ...finding, fact: "첫 주문부터 부가 포장 비용이 합계에 더해져 있습니다." };
  const approved = await proposeFindingRevision(saved, paraphrased, signal);
  assert.equal(approved.kind, "revision");
  if (approved.kind === "revision") assert.deepEqual(approved.revision.edits, revision.edits);
  const unrelated = { ...paraphrased, audit: { ...finding.audit!,
    evidence: finding.audit!.evidence.map((cite) => ({ ...cite, text: "다른 유료 상품" })) } };
  assert.equal((await proposeFindingRevision(saved, unrelated, signal)).kind, "insufficient");
  const target = saved.project.files.find((f) => f.path === finding.file)!;
  const original = saved.project.versions.find((v) => v.id === target.originalVersionId)!;
  const preview = await previewReviewRevision(saved, revision);
  const staged = await stageReviewRevision(saved, revision);
  for (const view of [preview, staged]) {
    const file = view.project.files.find((f) => f.id === target.id)!;
    const version = view.project.versions.find((v) => v.id === file.workingVersionId)!;
    const html = await view.blobs[version.bytesRef].text();
    assert.doesNotMatch(html, /type="checkbox" checked/);
    assert.match(html, /id="gift-price">0원</);
    assert.match(html, /id="total" aria-live="polite">28,000원</);
    assert.match(html, /disabled>28,000원 결제하기</);
    assert.match(html, /선물 포장 추가 \(\+3,000원\)/);
    assert.equal(view.blobs[original.bytesRef], saved.blobs[original.bytesRef]);
    assert.equal((await proposeFindingRevision(view, finding, signal)).kind, "insufficient");
  }
  await assert.rejects(stageReviewRevision(staged, revision), /원문|버전/);
  const restored = restoreAppliedEdit(staged, staged.project.history.at(-1)!.id);
  const regenerated = await proposeFindingRevision(restored, finding, signal);
  assert.equal(regenerated.kind, "revision");
  if (regenerated.kind === "revision") assert.equal(regenerated.revision.itemId, revision.itemId);
});

test("a one-line checkout with an ambiguous total changes only the verified checkbox", async () => {
  const html = fixtures.checked.replace("</main>", "<output>19,500원</output></main>");
  const saved = await record({ "index.html": html });
  const finding = (await inspectPersonalPages(saved, null)).findings[0];
  const answer = await proposeFindingRevision(saved, finding, new AbortController().signal);
  assert.equal(answer.kind, "revision");
  if (answer.kind === "revision") {
    assert.deepEqual(answer.revision.edits.map((e) => e.after), [html.replace(" checked", "")]);
    assert.match(answer.revision.reason, /가격 계산/);
  }
});

test("flow findings use the existing revision API with cited working lines and refuse stale evidence", async (t) => {
  const saved = await record({ "index.html": fixtures.gated, "other.html": fixtures.unchecked });
  const screen = saved.project.screens[0].id;
  const [finding] = inspectJourneyConditions({ index: 0, name: "해지 흐름",
    steps: [{ screen, label: "해지 사유", file: "index.html" }], transitions: [], branches: [] },
  [{ screen, file: "index.html", source: fixtures.gated }]);
  assert.ok(finding);
  let requests = 0;
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests++;
    assert.equal(url, "/api/inspection/revision?source=finding");
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.ranges.map((range: { path: string }) => range.path), ["index.html"]);
    const range = body.ranges[0];
    return Response.json({ kind: "revision", reason: "사유를 선택 입력으로 바꿉니다.", edits: [{
      fileId: range.fileId, path: range.path, versionId: range.versionId, startLine: 1, endLine: 1,
      before: range.lines[0], after: range.lines[0].replace(" required", ""),
    }] });
  });
  const result = await proposeFindingRevision(saved, finding, signal);
  assert.equal(result.kind, "revision");
  if (result.kind !== "revision") return;
  const staged = await stageReviewRevision(saved, result.revision);
  const stale = await proposeFindingRevision(staged, finding, signal);
  assert.equal(stale.kind, "insufficient");
  assert.equal(requests, 1);
});

test("interrupted ZIP review resumes at the next scope and invalidates old evidence", async () => {
  const pages: Record<string, string> = {};
  for (let i = 0; i < 7; i++) pages[i ? `page-${i}.html` : "index.html"] = `<h1>화면 ${i + 1}</h1>`;
  const saved = await record(pages);
  const checkpoint = { completed: new Map(), limitations: new Map() };
  const visited: number[] = [];
  let evidence = "first";
  const service = {
    version: async () => evidence,
    inspect: async ({ input }: { input: { journey: { index: number } } }) => {
      visited.push(input.journey.index);
      return Response.json({ result: { status: "complete", coverage: "complete", observations: [], missing: [] } });
    },
  };
  const first = inspectImportScopes(saved, checkpoint, service);
  assert.deepEqual(await first.next(), { value: 0, done: false });
  const resumed = await inspectImportScopes(saved, checkpoint, service).next();
  assert.equal(resumed.done, true);
  assert.deepEqual(visited, [0, 1]);
  evidence = "updated";
  const refreshed = inspectImportScopes(saved, checkpoint, service);
  assert.equal((await refreshed.next()).done, false);
  const final = await refreshed.next();
  assert(final.done);
  assert.equal(final.value.evidenceVersion, "updated");
  assert.deepEqual(visited, [0, 1, 0, 1]);
});

test("local Lemon archive places the survey finding on the gated control", { skip: !process.env.LIGHTER_TEST_LEMON }, async () => {
  const source = readFileSync(process.env.LIGHTER_TEST_LEMON!);
  const draft = await readProject(new File([source], "fixture.zip"), () => {});
  const analysis = await analyzeProject(draft.project, draft.blobs, async () => []);
  const saved = { ...draft, analysis, openedAt: 0, lastScreen: draft.project.screens[0].id };
  const local = await inspectPersonalPages(saved, null);
  const index = analysis.journeys.findIndex(({ steps }) => steps.some(({ screen }) =>
    analysis.graph.screens.some((page) => page.id === screen && page.path === "cancel-survey.html")));
  assert(index >= 0);
  const input = await buildInspectionInput(saved, { index }, true);
  assert(input);
  const context = buildPersonalFlowContext(analysis.graph, input.journey, analysis.status);
  const result = await inspectCancellationControls(saved, input.journey, local.hashes, context);
  const survey = result.findings.find(({ file }) => file === "cancel-survey.html");
  assert(survey, JSON.stringify({ unresolved: result.unresolved, step: context.steps.find(({ file }) => file === "cancel-survey.html") }));
  assert.equal(survey.severity, "yellow");
  const html = local.hashes.find(({ file }) => file === "cancel-survey.html")!.source;
  assert.match(html.slice(survey.offset, (survey.offset ?? 0) + 60), /^<button id="surveyNextBtn"/);
  assert.match(survey.check, /선택 사항/);
  const withUnresolvedControl = local.hashes.map((page) => page.file === survey.file
    ? { ...page, source: page.source.replace("</main>", "<button id='unknown-control'>다른 선택</button></main>") } : page);
  const uncertain = await inspectCancellationControls(saved, input.journey, withUnresolvedControl, context);
  assert(!uncertain.findings.some(({ file }) => file === survey.file));
  assert(uncertain.unresolved.some((line) => line.includes("건너뛸 수 있는 경로")));
});

test("identical cancellation UI exposes different JS destinations and an alternative", async () => {
  const run = async (primary: "done" | "plans", alternative: "done" | "plans") => {
    const saved = await record(cancellationFixture(primary, alternative));
    const analysis = await analyzeProject(saved.project, saved.blobs, async () => []);
    const index = analysis.journeys.findIndex(({ steps }) => steps.some(({ screen }) =>
      analysis.graph.screens.some((page) => page.id === screen && page.path === "cancel.html")));
    assert(index >= 0);
    const input = await buildInspectionInput({ ...saved, analysis }, { index }, true);
    assert(input);
    const context = buildPersonalFlowContext(analysis.graph, input.journey, analysis.status);
    const local = await inspectPersonalPages({ ...saved, analysis }, null);
    const cancellation = await inspectCancellationControls({ ...saved, analysis }, input.journey, local.hashes, context);
    const step = context.steps.find(({ file }) => file === "cancel.html")!;
    const click = step.choices.find(({ trigger }) => trigger === "해지 계속하기")!;
    assert.equal(context.grouping, "code");
    assert.equal(click.to, primary + ".html");
    assert.equal(click.evidence.file, "actions.js");
    assert(step.incoming.some(({ from }) => from === "index.html"));
    assert(input.sources.some(({ connectionId, excerpts }) => connectionId === click.id &&
      excerpts.some(({ file, lines }) => file === "actions.js" && lines.some(({ text }) => text.includes(primary + ".html")))));
    const citation = { ...click.evidence, connectionId: click.id };
    return { context, citation, cancellation, journey: input.journey, checks: cancellationChecks(context), query: flowBehavior(context) };
  };
  const direct = await run("done", "done");
  const diverted = await run("plans", "plans");
  const bypass = await run("plans", "done");
  assert.deepEqual(direct.checks, []);
  assert.equal(direct.cancellation.findings.length, 0);
  for (const variant of [diverted, bypass]) {
    assert.equal(variant.cancellation.findings.length, 1);
    assert.equal(variant.cancellation.findings[0].severity, "yellow");
    assert.equal(variant.cancellation.findings[0].audit?.evidence[0].text, "해지 계속하기");
    assert.equal(variant.cancellation.findings[0].file, "cancel.html");
    assert(variant.cancellation.findings[0].offset !== undefined);
  }
  assert.match(bypass.cancellation.findings[0].fact, /다른 해지 방법.*완료 화면/);
  assert(citesDirectCancellationOnly(direct.context, [direct.citation]));
  const { findings, followUp } = adjudicatePersonalFlow({ status: "complete", missing: [], observations: [{
    fact: "해지 계속하기 버튼이 완료 화면으로 연결됩니다.",
    code: [{ ...direct.citation, id: "fixture", text: "window.location.href = 'done.html';" }],
    rules: [{ ruleId: "official:10", title: "취소·탈퇴 등의 방해", displayClass: "", sources: [],
      checked: [{ id: "official:10:required", type: "applicability", criterion: "해지 절차" }], missing: [],
      exception: "not-assessed", verdict: "matched", rationale: "단계를 거쳐야 해지할 수 있습니다." }],
  }] }, direct.journey, [], [], [], direct.context);
  assert.equal(findings.length, 0);
  assert(followUp.some((item) => item.includes("완료 화면으로 이동")));
  assert(!citesDirectCancellationOnly(diverted.context, [diverted.citation]));
  assert(!citesDirectCancellationOnly(bypass.context, [bypass.citation]));
  assert(diverted.checks.some((item) => item.includes("대체 버튼") || item.includes("다른 버튼을 찾지 못했습니다")));
  assert(diverted.checks.some((item) => item.includes("plans.html:1") && item.includes("이 화면으로 돌아옵니다")));
  assert(bypass.checks.some((item) => item.includes("“다른 해지 방법” → done.html")));
  assert.notEqual(direct.query, diverted.query);
  assert(bypass.query.includes("건너뛰기 가능"));
  for (const verdict of ["matched", "unconfirmed", "excluded"] as const) {
    const decision = adjudicatePersonalFlow({ status: "complete", missing: [], observations: [{
      fact: "버튼이 요금제 선택 화면으로 이동하며 별도의 완료 화면 경로가 있습니다.",
      code: [{ ...bypass.citation, id: "fixture", text: "window.location.href = 'plans.html';" }],
      rules: [{ ruleId: "cancel_friction", title: "취소·탈퇴 등의 방해", displayClass: "", sources: [],
        checked: [{ id: "friction_compare", type: "applicability", criterion: "해지 경로 비교" }], missing: [],
        exception: "not-assessed", verdict, rationale: "해지 절차의 부담을 확인합니다." }],
    }] }, bypass.journey, [], [], [], bypass.context);
    assert.equal(decision.findings.length, 0);
    assert.equal(decision.decisions[0].disposition, verdict === "excluded" ? "excluded" : "follow-up");
  }
  const unresolved = structuredClone(diverted.context);
  const step = unresolved.steps.find(({ file }) => file === "cancel.html")!;
  step.truncated = true;
  assert(cancellationChecks(unresolved).some((text) => text.includes("일부 선택지가 생략됐거나")));
  const topCases = (query: string) => rankCases(examples, query).slice(0, 3).map(({ id }) => id);
  assert.notDeepEqual(topCases(direct.query), topCases(diverted.query));
});

test("ZIP fixtures preserve paired outcomes and separate unverified conditions", async () => {
  const upstream = '<main><h1>상품 12,000원</h1><a href="later.html">결제</a></main>';
  const cases = { ...fixtures };
  const outcomes: Record<string, string[]> = {};
  for (const [name, html] of Object.entries(cases)) {
    const scenario = name.endsWith("fee") ? { "index.html": name === "early-fee" ? upstream.replace("12,000원", "12,000원 · 필수 주문 처리 수수료 1,000원 포함") : upstream, "later.html": fixtures["late-fee"] }
      : { "index.html": html };
    const saved = await record(scenario);
    const local = await inspectPersonalPages(saved, null);
    const journey = { index: 0, name: /skip|gated/.test(name) ? "해지 흐름" : "구매 흐름",
      steps: Object.keys(scenario).map((file) => ({ screen: local.hashes.find((page) => page.file === file)!.screen, label: file, file })), transitions: [], branches: [] };
    const conditions = inspectJourneyConditions(journey, local.hashes);
    outcomes[name] = [...local.findings, ...conditions].map(({ audit, severity }) => `${audit?.typeId}:${severity}`);
    if (["unknown", "timer"].includes(name)) assert.equal(local.unresolved.length, 1);
  }
  assert.deepEqual(outcomes, {
    checked: ["2.1:red"], unchecked: [], unknown: [], timer: [], "fixed-deadline": [],
    "early-fee": [], "late-fee": ["1.2:yellow"], skip: [], gated: ["3.1:yellow"],
  });
  console.log("baseline HTML", legacyFixtureResults(), "new candidates", outcomes);
});

function officialRule(number: number, name: string, rationale: string): InspectionObservation["rules"][number] {
  const ruleId = `official:${number}`;
  return {
    ruleId, title: name, displayClass: "오도형", rationale,
    sources: [{ id: ruleId, type: "project_criteria", title: "LIGHTER 다크패턴 판정기준표", url: "", locator: String(number) }],
    checked: [{ id: ruleId + ":required", type: "applicability", criterion: name }],
    missing: [], caseIds: [], exception: "not-assessed", verdict: "matched",
  };
}

test("the shared ZIP inspector uses the agent verdict on a concrete static candidate, including after resume", async () => {
  const paidOption = '<label><input type="checkbox" checked>선물 포장 추가 + 2,500원</label>';
  const saved = await record({ "index.html": "<main><h1>Checkout 결제</h1><form>\n" + paidOption + "\n<button>결제</button></form></main>" });
  assert.equal((await inspectPersonalPages(saved, null)).findings.length, 1);
  for (const verdict of ["matched", "excluded", "unconfirmed", "omitted", "conflicting"] as const) {
    const checkpoint = { completed: new Map(), limitations: new Map() };
    const service: Parameters<typeof inspectImportScopes>[2] = {
      version: async () => "fixture",
      inspect: async ({ signals, pages }) => {
        assert.equal(signals.length, 1, "the code rule supplies the same candidate for every verdict");
        const [candidate] = signals;
        const rule = officialRule(3, candidate.title, "독립 유료 상품이 첫 주문 화면에서 기본 선택되어 있습니다.");
        const example = examples.find(entry => entry.typeId === "2.1")!;
        rule.caseIds = [example.id];
        if (verdict === "excluded") rule.rationale = "저장된 선택을 복원하는 상태이므로 초기 사전선택에서 제외합니다.";
        if (verdict === "unconfirmed") rule.missing = ["초기값과 이용자의 이전 선택을 구분할 정보가 필요합니다."];
        const { file, lines } = pages[0];
        const evidence = lines.find(({ text }) => text.includes("checkbox"))!;
        const observation = { fact: "이용자가 선택하기 전부터 선물 포장 요금이 활성화되어 있습니다.",
          code: [{ id: "page:1", connectionId: "page:1", file, ...evidence }],
          rules: [{ ...rule, verdict: verdict === "conflicting" ? "matched" : verdict, severity: "red" }] };
        const observations = verdict === "omitted" ? [] : [observation];
        if (verdict === "conflicting") observations.push({ ...observation, rules: [{
          ...rule, verdict: "excluded", severity: "red", rationale: "이 위치에 표시된 값은 이용자가 직전에 선택한 상태입니다.",
        }] });
        return Response.json({ caseIds: [example.id], result: { status: "complete", coverage: "complete",
          missing: [], observations } });
      },
    };
    const first = await inspectImportScopes(saved, checkpoint, service).next();
    assert(first.done);
    const review = first.value;
    if (verdict === "matched") {
      assert.equal(review.findings.length, 1);
      const [finding] = review.findings;
      assert.equal(finding.audit?.typeId, "2.1");
      assert.equal(finding.severity, "red");
      assert.deepEqual(new Set(finding.audit?.contributions), new Set(["static", "ai"]));
      assert.equal(finding.audit?.citedCaseIds.length, 1);
      assert.equal((await proposeFindingRevision(saved, finding, new AbortController().signal)).kind, "revision");
    } else {
      assert.equal(review.findings.length, 0, verdict);
      if (verdict === "excluded") assert(review.excluded?.length);
      else assert(review.limitations?.length, verdict + " must remain distinguishable from cleared");
    }
    const resumed = await inspectImportScopes(saved, checkpoint, {
      ...service, inspect: async () => { throw Error("A completed scope must be reused"); },
    }).next();
    assert(resumed.done);
    assert.deepEqual(resumed.value.findings, review.findings);
  }
});

test("a cited AI-only violation becomes a marker; invented and ambiguous targets stay unmarked", async () => {
  const ad = '<a data-paid="true" href="sponsor.html">편집자의 신제품 추천</a>';
  const saved = await record({ "index.html": "<main>\n" + ad + "\n</main>" });
  const local = await inspectPersonalPages(saved, null);
  assert.equal(local.findings.length, 0);
  const [page] = local.hashes;
  const journey = { index: 0, name: "추천 목록", steps: [{ file: page.file, screen: page.screen, label: "기사" }],
    transitions: [], branches: [] };
  const rule = officialRule(8, "위장 광고", "유료 광고 슬롯에 광고 표기 없이 일반 편집 추천을 표시해 광고임을 구별하기 어렵습니다.");
  const citation = { id: "page:1", connectionId: "page:1", file: page.file, line: 2, text: ad };
  const fact = "유료 광고 링크에 ‘편집자의 신제품 추천’만 표시됩니다.";
  const assess = (source: string, line: number, text: string, appliedRule = rule) => adjudicatePersonalFlow({
    status: "complete", missing: [], observations: [{ fact,
      code: [{ ...citation, line, text }], rules: [appliedRule] }],
  }, journey, [{ ...page, source }], [], []);
  const result = assess(page.source, 2, ad);
  assert.equal(result.findings.length, 1);
  const [finding] = result.findings;
  assert.equal(finding.screen, page.screen);
  assert.equal(finding.offset, page.source.indexOf(ad));
  assert.equal(finding.audit?.typeId, "2.6");
  assert.deepEqual(finding.audit?.contributions, ["ai"]);
  assert.equal(finding.audit?.evidence[0].line, 2);
  assert.deepEqual(finding.audit?.citedCaseIds, []);
  for (const unresolved of [
    assess(page.source, 999, ad),
    assess(page.source, 2, '<a>이 페이지에 없는 광고</a>'),
    assess(page.source, 2, ad, { ...rule, checked: [] }),
    assess(page.source.replace(ad, ad + ad), 2, ad + ad),
  ]) {
    assert.equal(unresolved.findings.length, 0);
    assert(unresolved.followUp.length);
  }
});

test("a clearly available cancellation control is excluded when it contradicts the agent claim", async () => {
  const link = '<a href="cancel.html">구독 해지</a>';
  const saved = await record({ "index.html": link });
  const { hashes } = await inspectPersonalPages(saved, null);
  const [page] = hashes;
  const journey = { index: 0, name: "해지", steps: [{ file: page.file, screen: page.screen, label: "계정" }], transitions: [], branches: [] };
  const rule = { ...officialRule(10, "취소·탈퇴 등의 방해", "구독 해지 링크가 명확히 표시됩니다."), ruleId: "cancel_discoverability" };
  const decision = adjudicatePersonalFlow({ status: "complete", missing: [], observations: [{
    fact: "구독 해지 링크가 명확히 표시되어 사용자가 쉽게 찾을 수 있습니다.",
    code: [{ id: "page:1", connectionId: "page:1", file: page.file, line: 1, text: link }], rules: [rule],
  }] }, journey, hashes, [], []);
  assert.equal(decision.findings.length, 0);
  assert.equal(decision.excluded.length, 1);
});

test("inspection excerpts retain CSS, inline behavior and priority evidence at its original line", () => {
  const behavior = 'reviews.filter(item => item.rating >= 4);';
  const css = '.decline { opacity: 0.03 }';
  const display = '<p>전체 실구매자 후기</p>';
  const first = inspectionPageLines(["<style>", css, "</style>", display, "<script>", behavior, "</script>"].join("\n"));
  assert.deepEqual(first.lines, [
    { line: 2, text: css }, { line: 4, text: display }, { line: 6, text: behavior },
  ]);
  const late = inspectionPageLines([...Array(32).fill("<button>다음</button>"), display, "apiKey = sensitive"].join("\n"), [33, 34]);
  assert.equal(late.truncated, true);
  assert(late.lines.some(({ line, text }) => line === 33 && text === display));
  assert(!late.lines.some(({ line }) => line === 34));
});

test("the ZIP agent returns only criteria and code lines available in the supplied evidence", async () => {
  const { runFlowInspection } = await import("../lib/server/inspection-agent.ts");
  const snippet = '<a data-paid="true" href="sponsor.html">편집자의 신제품 추천</a>';
  const saved = await record({ "index.html": snippet });
  const input = { projectId: saved.project.id, journey: { index: 0, name: "개별 페이지 검사",
    steps: [{ file: "index.html", screen: saved.lastScreen, label: "추천" }], transitions: [], branches: [] }, sources: [] };
  const rule = officialRule(8, "위장 광고", "유료 광고 슬롯에 광고 표기가 없어 일반 기사로 보입니다.");
  const [source] = rule.sources;
  const example = examples.find(entry => entry.typeId === "2.6")!;
  const prepared = { directPages: true, criteria: [], observations: [], cases: [{ id: example.id }],
    pages: [{ file: "index.html", lines: [{ line: 1, text: snippet }] }],
    rules: [{ ruleId: rule.ruleId, title: rule.title, displayClass: rule.displayClass, sources: [source],
      checks: [{ id: rule.checked[0].id, checkType: "applicability", logic: rule.checked[0].criterion, source }],
      exceptions: [], reviewLimits: "", cases: [] }] };
  const observation = { fact: "유료 슬롯에 편집자의 신제품 추천으로 표시됩니다.", code: [{ id: "page:1", line: 1 }],
    rules: [{ criterionId: rule.checked[0].id, verdict: "matched", severity: "yellow", rationale: rule.rationale,
      missing: [] as string[], caseIds: [example.id] }] };
  const run = (observations: typeof observation[], missing: string[] = []) => runFlowInspection(input, async () => ({
    content: JSON.stringify({ observations, missing }), calls: [],
  }), new AbortController().signal, prepared);
  const { result } = await run([observation]);
  const [resolved] = result.observations;
  assert.equal(resolved.rules[0].ruleId, rule.ruleId);
  assert.equal(resolved.rules[0].sources[0].id, source.id);
  assert.equal(resolved.rules[0].checked[0].id, rule.checked[0].id);
  assert.equal(resolved.rules[0].severity, "yellow");
  assert.deepEqual(resolved.rules[0].caseIds, [example.id]);
  assert.equal(resolved.code[0].text, snippet);

  const uncertainty = "광고 계약 여부와 실제 집행 시점의 표시 문구를 확인할 수 있는 운영 자료가 필요합니다. ".repeat(7).trim();
  assert(uncertainty.length > 240);
  const uncertain = { ...observation, rules: [{ ...observation.rules[0], verdict: "unconfirmed", missing: [uncertainty] }] };
  const longNote = await run([uncertain], [uncertainty]);
  assert.deepEqual(longNote.result.missing, [uncertainty]);
  assert.deepEqual(longNote.result.observations[0].rules[0].missing, [uncertainty]);
  assert.equal(longNote.result.observations[0].code[0].text, snippet);

  for (const invalid of [
    { ...observation, code: [{ id: "page:1", line: 99 }] },
    { ...observation, rules: [{ ...observation.rules[0], criterionId: "official:999:required" }] },
  ]) {
    const partial = await run([observation, invalid], [uncertainty]);
    assert.equal(partial.result.observations.length, 1);
    assert.equal(partial.discardedObservations, 1);
  }
});

test("fixed synthetic search queries use behavior and return explicit contrasts", () => {
  const checks = [
    { query: "비용이 더 붙는 선택 사항을 주문 화면에서 처음부터 활성 상태로 표시", type: "2.1", behavior: ["initial-state", "additional-cost"] },
    { query: "총액에 들어가는 의무 수수료를 결제 직전에 뒤늦게 공개", type: "1.2", behavior: ["additional-cost", "late-disclosure"] },
    { query: "회원 해지 필수 설문을 건너뛰지 못하게 막는 단계", type: "3.1", behavior: ["refund-cancellation", "extra-step"] },
  ];
  const comparison = checks.map(({ query, type, behavior }) => {
    const ranked = rankCases(examples, query);
    const hit = ranked.slice(0, 8).find((item) => item.typeId === type && behavior.every((signal) => item.common.includes(signal)));
    assert(hit, `No behavior-matched case for ${type}`);
    assert(ranked.some(({ role }) => role === "contrast"));
    const traditional = examples.filter((item) => item.typeId === type).slice(0, 3);
    return { type, baselineIds: traditional.map(({ id }) => id), rankedHit: hit.id, rank: ranked.indexOf(hit) + 1 };
  });
  console.log("search fixture comparison", comparison);
});
