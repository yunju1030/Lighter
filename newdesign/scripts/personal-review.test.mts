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
  assert.equal(survey.severity, "red");
  assert(survey.audit?.evidence.some(({ text }) => text.includes("disabled = !selection()")));
  assert(survey.audit?.evidence.some(({ text }) => text.includes("if (!selection()) return")));
  assert(survey.audit?.evidence.some(({ text }) => text.includes("cancel-offer.html")));
  const html = local.hashes.find(({ file }) => file === "cancel-survey.html")!.source;
  assert.match(html.slice(survey.offset, (survey.offset ?? 0) + 60), /^<button id="surveyNextBtn"/);
  assert.match(survey.check, /선택 사항/);
  const withUnresolvedControl = local.hashes.map((page) => page.file === survey.file
    ? { ...page, source: page.source.replace("</main>", "<button id='unknown-control'>다른 선택</button></main>") } : page);
  const uncertain = await inspectCancellationControls(saved, input.journey, withUnresolvedControl, context);
  assert(!uncertain.findings.some(({ file }) => file === survey.file));
  assert(uncertain.unresolved.some((line) => line.includes("건너뛸 수 있는 경로")));
});

test("only a verified forced exit survey with a feedback question earns a warning", async () => {
  const html = `<main><h1>해지 사유를 알려주세요</h1><fieldset><legend>해지 이유</legend>
<label><input type="radio" name="answer" value="cost">가격이 비싸요</label>
<label><input type="radio" name="answer" value="use">자주 사용하지 않아요</label>
</fieldset><button id="continue" disabled>다음</button></main><script src="survey.js"></script>`;
  const script = `const options = [...document.querySelectorAll('[name="answer"]')];
const next = document.getElementById('continue');
const selected = () => options.find(option => option.checked);
function update() { next.disabled = !selected(); }
options.forEach(option => option.addEventListener('change', update));
next.addEventListener('click', () => {
  if (!selected()) return;
  window.location.href = 'finish.html';
});`;
  const run = async (source: string, js: string) => {
    const draft = await record({ "index.html": '<main><h1>멤버십</h1><a href="feedback.html">해지하기</a></main>',
      "feedback.html": source, "finish.html": "<main><h1>해지 신청 완료</h1></main>", "survey.js": js });
    const analysis = await analyzeProject(draft.project, draft.blobs, async () => []);
    const saved = { ...draft, analysis };
    const local = await inspectPersonalPages(saved, null);
    const index = analysis.journeys.findIndex(journey => journey.steps.some(step =>
      analysis.graph.screens.some(page => page.id === step.screen && page.path === "feedback.html")));
    const input = await buildInspectionInput(saved, { index }, true);
    assert(input);
    const context = buildPersonalFlowContext(analysis.graph, input.journey, analysis.status);
    return inspectCancellationControls(saved, input.journey, local.hashes, context);
  };
  const forced = await run(html, script);
  assert.deepEqual(forced.findings.map(f => [f.file, f.severity]), [["feedback.html", "red"]]);
  const optional = await run(html.replace(" disabled", ""), script.replace("if (!selected()) return;", "").replace("!selected();", "false;"));
  assert.equal(optional.findings.length + optional.unresolved.length, 0);
  assert.equal((await run(html.replace("</fieldset>", '</fieldset><a href="finish.html">건너뛰기</a>'), script)).findings.length, 0);
  assert.equal((await run(html.replace("해지 이유", "해지 전 본인 확인 방법"), script)).findings.length, 0);
  assert.equal((await run(html.replace("자주 사용하지 않아요", "응답하지 않음"), script)).findings.length, 0);
  assert(!(await run(html, script.replace("next.disabled = !selected();", "next.disabled = true;")))
    .findings.some(item => item.severity === "red"));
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
    assert(unresolved.coverageNotes.length);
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
      missing: [] as string[], nextCheck: "클릭 전에 유료 광고라는 안내가 보이는지 살펴보세요.", caseIds: [example.id] }] };
  const run = (observations: typeof observation[], missing: string[] = []) => runFlowInspection(input, async () => ({
    content: JSON.stringify({ observations, missing }), calls: [],
  }), new AbortController().signal, prepared);
  const { result } = await run([observation]);
  const [resolved] = result.observations;
  assert.equal(resolved.rules[0].ruleId, rule.ruleId);
  assert.equal(resolved.rules[0].sources[0].id, source.id);
  assert.equal(resolved.rules[0].checked[0].id, rule.checked[0].id);
  assert.equal(resolved.rules[0].severity, "yellow");
  assert.equal(resolved.rules[0].nextCheck, observation.rules[0].nextCheck);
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

test("ZIP review requests just the overlooked code candidate and keeps other grounded verdicts", async () => {
  const { runFlowInspection } = await import("../lib/server/inspection-agent.ts");
  const lines = [{ line: 1, text: '<a data-paid="true">오늘의 추천</a>' },
    { line: 2, text: '<label><input type="checkbox" checked>선물 포장 3,000원</label>' }];
  const saved = await record({ "index.html": lines.map(item => item.text).join("\n") });
  const input = { projectId: saved.project.id, journey: { index: 0, name: "개별 페이지 검사",
    steps: [{ file: "index.html", screen: saved.lastScreen, label: "주문" }], transitions: [], branches: [] }, sources: [] };
  const rules = [officialRule(8, "위장 광고", "유료 추천을 광고로 구분할 수 없어요."),
    officialRule(3, "특정옵션의 사전선택", "유료 포장이 기본으로 선택돼 있어요.")];
  const output = (i: number) => ({ fact: rules[i].rationale, code: [{ id: "page:1", line: i + 1 }],
    rules: [{ criterionId: rules[i].checked[0].id, verdict: "matched", severity: "red", rationale: rules[i].rationale, missing: [], caseIds: [] }] });
  const pending = { title: rules[1].title, fact: rules[1].rationale!, criterionId: rules[1].checked[0].id,
    locations: [{ id: "page:1", line: 2 }] };
  const prepared = { directPages: true, criteria: [], observations: [pending], cases: [],
    pages: [{ file: "index.html", lines }], rules: rules.map(rule => ({
      ruleId: rule.ruleId, title: rule.title, displayClass: rule.displayClass, sources: rule.sources,
      checks: [{ id: rule.checked[0].id, checkType: "applicability", logic: rule.checked[0].criterion, source: rule.sources[0] }],
      exceptions: [], reviewLimits: "", cases: [],
    })) };
  for (const answer of ["matched", "excluded", "omitted"]) {
    let calls = 0;
    const run = await runFlowInspection(input, async history => {
      calls++;
      if (calls === 2) assert.equal(history.at(-1)?.role, "user");
      const second = output(1);
      second.rules[0].verdict = answer;
      return { calls: [], content: JSON.stringify({ observations: calls === 1 ? [output(0)] : answer === "omitted" ? [] : [second], missing: [] }) };
    }, new AbortController().signal, prepared);
    assert.equal(calls, 2);
    assert.equal(run.result.status, answer === "omitted" ? "insufficient" : "complete");
    assert.deepEqual(run.result.observations.flatMap(o => o.rules.map(r => r.verdict)), answer === "omitted" ? ["matched"] : ["matched", answer]);
  }
  const candidateInput = { ...prepared, observations: [{ ...pending, suggestedSeverity: "red" as const }] };
  for (const [id, verdict, expected] of [["K1", "accept", 1], ["K2", "accept", 0], ["K1", "revise", 0]] as const) {
    const output = await runFlowInspection(input, async () => ({ calls: [], content: JSON.stringify({
      candidateReviews: [{ id, verdict, rationale: "선택하기 전에 추가 요금이 반영돼요." }], observations: [], missing: [],
    }) }), new AbortController().signal, candidateInput);
    assert.equal(output.result.observations.length, expected);
    if (expected) {
      assert.equal(output.result.observations[0].code[0].text, lines[1].text);
      assert.equal(output.result.observations[0].rules[0].severity, "red");
    }
  }
});

test("channel restrictions and unlimited repeated prompts are not read as evidence of an available choice", async () => {
  for (const [type, ruleId, label, fact] of [
    [10, "cancel_channel", "전화로 해지하기", "해지는 전화로만 가능하고 온라인 해지 경로가 없어요."],
    [13, "official:13", "인상에 동의하기", "인상을 거절해도 횟수 제한 없이 같은 요구를 다시 보여줘요."],
  ] as const) {
    const html = '<button>' + label + '</button>';
    const saved = await record({ "index.html": html });
    const { hashes } = await inspectPersonalPages(saved, null);
    const [page] = hashes;
    const journey = { index: 0, name: "멤버십", steps: [{ file: page.file, screen: page.screen, label }], transitions: [], branches: [] };
    const followUp = "멤버십 설정에서 선택을 바꿀 수 있는지 살펴보세요.";
    const observation = { fact, code: [{ id: "page:1", connectionId: "page:1", file: page.file, line: 1, text: html }],
      rules: [{ ...officialRule(type, label, fact), ruleId, severity: "yellow" as const, nextCheck: followUp, missing: [] as string[] }] };
    const review = adjudicatePersonalFlow({ status: "complete", observations: [observation], missing: [] }, journey, hashes, [], []);
    assert.equal(review.findings.length, 1);
    assert.equal(review.findings[0].check, followUp);
    assert.deepEqual(review.followUp, []);
    observation.rules[0].missing = [followUp];
    const unclear = adjudicatePersonalFlow({ status: "complete", observations: [observation], missing: [followUp] }, journey, hashes, [], []);
    assert.equal(unclear.findings.length, 0);
    assert.deepEqual(unclear.followUp, [fact + " · " + followUp]);
  }
});

test("a ZIP can use the shared OpenAI server configuration without a ZIP-specific key", async t => {
  const { configuredPersonalInspectionModel } = await import("../lib/server/inspection-model.ts");
  const names = ["LIGHTER_ZIP_OPENROUTER_MODEL", "LIGHTER_PERSONAL_OPENAI_API_KEY", "OPENAI_API_KEY", "LIGHTER_AI_PROVIDER", "LIGHTER_AI_API_KEY", "LIGHTER_AI_MODEL"];
  const previous = names.map(key => process.env[key]);
  try {
    delete process.env.LIGHTER_ZIP_OPENROUTER_MODEL;
    delete process.env.LIGHTER_PERSONAL_OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.LIGHTER_AI_PROVIDER = "openai";
    process.env.LIGHTER_AI_API_KEY = "fixture-only";
    process.env.LIGHTER_AI_MODEL = "fixture-model";
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      assert.equal(JSON.parse(String(init.body)).model, "fixture-model");
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}" } }] });
    });
    const model = configuredPersonalInspectionModel();
    assert.equal((await model([], [], new AbortController().signal)).content, "{}");
    delete process.env.LIGHTER_AI_API_KEY;
    assert.throws(() => configuredPersonalInspectionModel(), { code: "provider_config" });
  } finally {
    names.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});

test("the ZIP model override sends only the OpenRouter key to the OpenRouter endpoint", async t => {
  const { configuredPersonalInspectionModel } = await import("../lib/server/inspection-model.ts");
  const keys = ["LIGHTER_ZIP_OPENROUTER_MODEL", "OPENROUTER_API_KEY", "openrouter_api_key", "OPENAI_API_KEY"];
  const previous = keys.map(k => process.env[k]);
  try {
    process.env.LIGHTER_ZIP_OPENROUTER_MODEL = "openai/gpt-6-sol";
    process.env.OPENAI_API_KEY = "direct-provider-test";
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.openrouter_api_key;
    assert.throws(() => configuredPersonalInspectionModel(), { code: "provider_config" });
    process.env.openrouter_api_key = "router-test";
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(new Headers(init.headers).get("authorization"), "Bearer router-test");
      const body = JSON.parse(String(init.body));
      assert.equal(body.model, "openai/gpt-6-sol");
      assert.equal(body.temperature, undefined);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}" } }] });
    });
    assert.equal((await configuredPersonalInspectionModel()([], [], new AbortController().signal)).content, "{}");
  } finally {
    keys.forEach((k, i) => { if (previous[i] === undefined) delete process.env[k]; else process.env[k] = previous[i]; });
  }
});

test("editable paid defaults are actionable, including native groups with a free alternative", async () => {
  const wrap = '<label><input type="checkbox" checked>선물 포장 +3,000원</label>';
  const radios = '<label><input type="radio" name="wrap" checked>선물 포장 +3,000원</label>' +
    '<label><input type="radio" name="wrap">포장 안 함 (무료)</label>';
  const choices = '<select><option>유료 보증 추가 2,000원</option><option>보증 안 함 0원</option></select>';
  const active = { wrap: '<form>' + wrap + '</form><aside><h2>주문 요약</h2></aside>', radios, choices };
  const normal = {
    freeWrap: '<div><label><input type="checkbox" checked>선물 포장 무료</label><span>상품 금액 28,000원</span></div>',
    freeRadio: radios.replace('name="wrap" checked', 'name="wrap"').replace('name="wrap">포장 안', 'name="wrap" checked>포장 안'),
    freeSelect: choices.replace('<option>보증 안 함', '<option selected>보증 안 함'),
    unrelatedGroup: radios.replace('name="wrap">포장 안', 'name="other">포장 안'),
    disabledAlternative: choices.replace('<option>보증 안 함', '<option disabled>보증 안 함'),
  };
  for (const [key, html] of Object.entries({ ...active, ...normal })) {
    const local = await inspectPersonalPages(await record({ "index.html": "<main><h1>주문 결제</h1>" + html + "</main>" }), null);
    assert.deepEqual(local.findings.map((item) => [item.audit?.typeId, item.severity]), key in active ? [["2.1", "red"]] : [], key);
    if (key in active) assert.equal(local.unresolved.length, 0, key);
  }
});

test("telephone-only cancellation survives generic markup; optional support and inclusive pricing are quiet", async () => {
  const saved = await record({
    "phone.html": "<main><h1>구독 관리</h1><div>구독 해지는 고객센터 전화로만 가능합니다.</div></main>",
    "support.html": "<main><h1>구독 관리</h1><p>해지 문의는 고객센터로 전화해 주세요.</p><a href='done.html'>지금 해지하기</a></main>",
    "advice.html": "<main><h1>구독 관리</h1><p>해지 관련 문의는 평일 전화로만 가능합니다.</p><p>구독 해지에 전화 상담은 필요하지 않아요.</p></main>",
    "total.html": "<main><h1>상품</h1><p>상품 가격에는 필수 서비스 수수료 1,000원이 이미 포함되어 있어요.</p></main>",
  });
  const local = await inspectPersonalPages(saved, null);
  assert.deepEqual(local.findings.map((f) => [f.file, f.audit?.typeId]), [["phone.html", "3.1"]]);
  assert.deepEqual(local.unresolved, []);
});

test("disconnected pages, script-only prices and necessary identity inputs do not create flow findings", async () => {
  const fee = "<p>상품가 외에 필수 서비스 수수료 1,000원이 별도로 추가됩니다.</p>";
  const saved = await record({
    "index.html": "<main><h1>상품 12,000원</h1></main>", "later.html": "<main>" + fee + "</main>",
    "setup.html": "<main><a href='later.html'>결제</a></main><script>const placeholder='12,000원';</script>",
    "cancel.html": "<main><h1>구독 해지</h1><form action='done.html'><label>본인 확인 이메일<input type='email' required></label><button>확인</button></form></main>",
  });
  const { hashes } = await inspectPersonalPages(saved, null);
  for (const paths of [["index.html", "later.html"], ["setup.html", "later.html"], ["cancel.html"]]) {
    const steps = paths.map((file) => ({ file, label: file, screen: hashes.find((page) => page.file === file)!.screen }));
    const matches = inspectJourneyConditions({ index: 0, name: "해지 흐름", steps, transitions: [], branches: [] }, hashes);
    assert.deepEqual(matches, [], paths.join(" → "));
  }
});

test("long checkout lines keep the paid control and its real line in the agent input", async () => {
  const filler = "<span>배송 가능</span>".repeat(40);
  const control = '<label><input type="checkbox" checked>선물 포장 추가 +3,000원</label>';
  const longLine = "<main><h1>주문 · 결제</h1><form>" + filler + control + "<button>결제하기</button></form></main>";
  const source = "<!doctype html>\r\n  " + longLine;
  const saved = await record({ "index.html": source });
  let signalCount = 0;
  let citedText = "";
  const result = await inspectImportScopes(saved, { completed: new Map(), limitations: new Map() }, {
    version: async () => "test",
    inspect: async ({ signals, pages }) => {
      signalCount = signals.length;
      citedText = pages[0].lines.find(item => item.line === 2)?.text ?? "";
      return Response.json({ result: { status: "complete", coverage: "complete", observations: [], missing: [] } });
    },
  }).next();
  assert.equal(signalCount, 1);
  assert.ok(citedText.includes(control) && longLine.includes(citedText) && citedText.length <= 300);
  assert.ok(result.done);
  assert.ok(result.value.limitations?.[0].coverageNotes?.some(note => note.includes("발췌")));
  assert.ok(!result.value.limitations?.[0].items.some(note => note.includes("발췌")));
  const privateLine = longLine + '<input name="access_token">';
  assert.equal(inspectionPageLines(privateLine, [1], [privateLine.indexOf(control)]).lines.length, 0);
});

test("compares the paid tier initially checked against alternatives billed over the same period", async () => {
  const sample = (choice: number, period = "월") =>
    "<main><h1>이용권 고르기</h1><fieldset><legend>이용권 선택</legend>" +
    [7_400, 9_500, 13_200].map((fee, i) => '<label><input name="tier" type="radio" value="' + i + '"' +
      (i === choice ? " checked" : "") + ">" + (i === 2 ? period : "월") + " " + fee.toLocaleString("en-US") + "원</label>").join("") + "</fieldset></main>";
  for (const [choice, period, expected] of [[2, "월", true], [2, "매달", true], [2, "매년", false], [0, "월", false], [-1, "월", false], [2, "연", false]] as const) {
    const local = await inspectPersonalPages(await record({ "offers.html": sample(choice, period) }), null);
    const result = local.findings.filter(f => f.audit?.ruleIds.includes("personal:highest-plan-default"));
    assert.equal(result.length, Number(expected));
    if (expected) { assert.equal(result[0].severity, "yellow"); assert.match(result[0].fact, /13,200원/); }
  }
});

test("significant conditions inside closed disclosures are flagged at the visible summary only on a commitment screen", async () => {
  const terms = "해지는 다음 갱신일부터 적용돼요. 이미 결제한 금액은 환불되지 않아요.";
  const disclosure = '<details><summary>운영 정책</summary><details><summary>기간 안내</summary><p>' + terms + '</p></details></details>';
  for (const [button, panels, exposed, expected] of [
    ["무료 체험 시작하기", disclosure, "", true],
    ["결제하기", disclosure.replaceAll("<details>", "<details open>"), "", false],
    ["결제하기", disclosure, "<p>" + terms + "</p>", false],
    ["다른 상품 보기", disclosure, "", false],
    ["결제하기", disclosure.replace(terms, "무제한 재생을 이용할 수 있어요."), "", false],
  ] as const) {
    const html = "<main><h1>주문 확인</h1><button>" + button + "</button>" + exposed + panels + "</main>";
    const result = (await inspectPersonalPages(await record({ "order.html": html }), null)).findings.filter(f => f.audit?.ruleIds.includes("personal:collapsed-checkout-terms"));
    assert.equal(result.length, Number(expected));
    if (expected) {
      assert.equal(result[0].severity, "red");
      assert.equal(result[0].offset, html.indexOf("<summary>운영 정책"));
    }
  }
});

test("local reference ZIP grounds tier and disclosure signals at the visible controls", { skip: !process.env.LIGHTER_TEST_LEMON }, async () => {
  const zip = readFileSync(process.env.LIGHTER_TEST_LEMON!);
  const draft = await readProject(new File([zip], "reference.zip"), () => {});
  const local = await inspectPersonalPages({ ...draft, openedAt: 0, lastScreen: draft.project.screens[0].id }, null);
  const plans = local.findings.find(f => f.audit?.ruleIds.includes("personal:highest-plan-default"));
  assert.equal(plans?.file, "plans.html");
  assert.equal(plans?.severity, "yellow");
  assert.match(plans!.fact, /16,900원/);
  assert.ok(plans?.audit?.evidence.some(e => e.text.includes("checked")));
  const terms = local.findings.find(f => f.audit?.ruleIds.includes("personal:collapsed-checkout-terms"));
  assert.equal(terms?.file, "checkout.html");
  assert.equal(terms?.severity, "red");
  assert.ok(terms?.audit?.evidence.some(e => e.line === 119 && e.text.includes("환불을 제공하지 않습니다")));
});

test("trial renewal links completed transactions and asks for only the still-missing consent or notice", async () => {
  const item = (date: string, action: string, amount: string, status = "", id = "") =>
    '<li data-plan-id="' + id + '"><div><time>' + date + "</time><span>" + action + "</span><b>" + amount + "</b></div>" + status + "</li>";
  const start = item("2025.02.01", "별빛 무료 체험 시작", "0원", "", "a");
  const charge = item("2025.03.01", "별빛 정기결제", "12,900원", "", "a");
  const notice = "<p>2025.02.21 유료 전환 안내 메일 발송 완료 · 12,900원</p>";
  const consent = "<p>2025.02.22 유료 전환에 동의 완료 · 12,900원</p>";
  const scenarios = [
    { rows: start + charge, expected: "전환 안내와 동의 기록" },
    { rows: start + charge, events: notice, expected: "동의 기록" },
    { rows: start + charge, events: consent, expected: "전환 안내 기록" },
    { rows: start + charge, events: notice + consent, expected: null },
    { rows: start + charge, events: notice.replace("02.21", "03.02") + consent, expected: "전환 안내 기록" },
    { rows: start + charge, events: notice.replace("12,900", "3,900") + consent, expected: "전환 안내 기록" },
    { rows: start + charge.replace("</div>", "</div><small>다음 결제 예정</small>"), expected: null },
    { rows: start + charge.replace("</div>", "</div><small>환불 완료</small>"), expected: null },
    { rows: start + charge + item("2025.03.02", "별빛 환불 완료", "12,900원"), expected: null },
    { rows: start + charge.replace("별빛", "기업용 클라우드"), expected: null },
    { rows: start + charge.replace('id="a"', 'id="b"'), expected: null },
    { rows: start + "</ul><ul>" + charge, expected: null },
    { rows: start + charge.replace("<li ", '<li data-status="pending" '), expected: null },
  ];
  for (const [index, sample] of scenarios.entries()) {
    const html = "<main><section><h2>결제 내역</h2><ul>" + sample.rows + "</ul></section>" + (sample.events ?? "") + "</main>";
    const local = await inspectPersonalPages(await record({ "activity.html": html }), null);
    const found = local.findings.filter(f => f.audit?.ruleIds.includes("personal:trial-to-paid-history"));
    assert.equal(found.length, sample.expected ? 1 : 0, "scenario " + index);
    if (sample.expected) {
      assert.equal(found[0].check, "첫 유료 결제 전의 " + sample.expected + "을 확인해 주세요.");
      assert.equal(found[0].severity, "yellow");
    }
  }
});

test("ledger review uses the first identifiable charge and respects the precision of displayed dates", async () => {
  const ledger = (rows: string[][], events = "") => "<table><caption>거래 기록</caption><tbody>\n" +
    rows.map(row => "<tr>" + row.map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("\n") +
    "</tbody></table>" + events;
  const free = ["4월 3일", "종이 구독 무료 이용 등록", "0원"];
  const first = ["4월 11일", "종이 구독 정기 청구", "18,200원"];
  const second = ["4월 19일", "종이 구독 정기 청구", "22,000원"];
  const scenarios = [
    { html: ledger([second, free, first]), expected: "4월 11일 정기결제 18,200원" },
    { html: ledger([free, first], "<p>4월 9일 유료 전환 안내 메일 발송 완료</p><p>4월 10일 유료 전환 동의 완료</p>") },
    { html: ledger([free, ["2026년 4월 11일", first[1], first[2]]]) },
    { html: ledger([["12월 31일", free[1], free[2]], ["1월 1일", first[1], first[2]]]) },
    { html: ledger([free, ["4월 32일", first[1], first[2]]]) },
    { html: ledger([free, [first[0], "도구 구독 정기 청구", first[2]]]) },
    { html: ledger([free, [first[0], first[1] + " 승인 대기", first[2]]]) },
  ];
  for (const { html, expected } of scenarios) {
    const result = await inspectPersonalPages(await record({ "activity.html": html }), null);
    const flags = result.findings.filter(x => x.audit?.ruleIds.includes("personal:trial-to-paid-history"));
    assert.equal(flags.length, expected ? 1 : 0, html);
    if (expected) assert.ok(flags[0].fact.includes(expected));
  }
});

test("original membership statement grounds trial-to-paid transition in two dated receipts", { skip: !process.env.LIGHTER_TEST_LEMON }, async () => {
  const draft = await readProject(new File([readFileSync(process.env.LIGHTER_TEST_LEMON!)], "reference.zip"), () => {});
  const review = await inspectPersonalPages({ ...draft, openedAt: 0, lastScreen: draft.project.screens[0].id }, null);
  const candidates = review.findings.filter(f => f.audit?.ruleIds.includes("personal:trial-to-paid-history"));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].file, "account-billed.html");
  assert.match(candidates[0].fact, /2026.12.04 무료 체험 0원과 2027.01.04 정기결제 16,900원/);
  assert.deepEqual(candidates[0].audit!.evidence.map(e => e.line), [75, 77, 74, 82, 84, 81]);
});

test("the only unresolved question on a corroborated receipt or selected tier stays on one yellow marker", async () => {
  const ledger = [
    "<main><h2>결제 내역</h2><ul><li>",
    "<time>2026.12.04</time><span>무료 체험 시작</span><b>0원</b></li>",
    "<li><time>2027.01.04</time><span>정기결제</span><b>16,900원</b></li></ul></main>",
  ].join("\n");
  const plans = ["<main><fieldset><legend>요금제 선택</legend>",
    '<label><input type="radio" name="plan">기본 월 5,000원</label>',
    '<label><input type="radio" name="plan" checked>맥스 월 16,900원</label>',
    "</fieldset></main>"].join("\n");
  for (const sample of [
    { type: 1, html: ledger, fact: '결제 내역에 "2026.12.04 무료 체험 시작 0원"과 "2027.01.04 레몬 맥스 정기결제 16,900원"이 나란히 표시돼 무료 체험 뒤 유료 전환이 예정돼 있어요. 다만 전환 전 별도 동의나 고지가 있었는지는 이 화면에서 확인되지 않아요.',
      missing: "무료 체험 종료 전 별도 동의·고지 기록 또는 가입 시 일괄 동의 약관", evidence: [2, 3] },
    { type: 3, html: plans, fact: "월 16,900원인 가장 비싼 요금제가 기본 선택된 상태로 표시돼요. 이전에 직접 고른 것인지는 알기 어려워요.",
      missing: "사용자가 이전에 직접 선택한 요금제인지 여부", evidence: [3] },
  ]) {
    const local = await inspectPersonalPages(await record({ "example.html": sample.html }), null);
    assert.equal(local.findings.length, 1);
    const [candidate] = local.findings;
    const [page] = local.hashes;
    const journey = { index: 0, name: "멤버십", steps: [{ file: page.file, screen: page.screen, label: "멤버십" }], transitions: [], branches: [] };
    const code = sample.evidence.map(line => ({ file: page.file, line, text: sample.html.split("\n")[line - 1], id: "page:1", connectionId: "page:1" }));
    const rule = { ...officialRule(sample.type, candidate.title, sample.fact), verdict: "unconfirmed" as const, severity: "red" as const, missing: [sample.missing] };
    const observation: InspectionObservation = { fact: sample.fact, code, rules: [rule] };
    const review = (observations: InspectionObservation[], withCandidate = true) => adjudicatePersonalFlow({
      status: "complete", observations, missing: [sample.missing],
    }, journey, local.hashes, withCandidate ? local.findings : [], []);
    const result = review([observation]);
    assert.deepEqual(result.findings.map(f => [f.severity, f.fact, f.check]), [["yellow", candidate.fact, candidate.check]]);
    assert.deepEqual(result.findings[0].audit?.contributions, ["static", "ai"]);
    assert.deepEqual(result.followUp, []);
    assert.deepEqual(result.coverageNotes, []);
    if (sample.type === 1) {
      const question = "무료 체험 종료 전 별도 동의·고지 기록 또는 자동 전환 결제 설정";
      const withSettings = review([{ ...observation, rules: [{ ...rule, missing: [question] }] }]);
      assert.deepEqual(withSettings.findings.map(item => item.severity), ["yellow"]);
      const separated = { ...observation, fact: "결제 내역에 무료 체험 시작 0원과 정기결제 16,900원이 표시돼 전환은 보이지만, 전환 전 별도 동의나 고지가 있었는지는 화면에 드러나지 않아요." };
      assert.deepEqual(review([separated]).findings.map(item => item.severity), ["yellow"]);
    }
    for (const uncertain of [
      { ...observation, fact: "관련 기록을 더 확인해 주세요." },
      { ...observation, fact: sample.type === 1 ? "결제 내역에 무료 체험 16,900원과 정기결제 0원이 차례로 표시돼요."
        : "월 16,900원과 월 5,000원 중 월 5,000원에 기본 체크가 표시돼요." },
      { ...observation, fact: sample.fact.replaceAll("16,900원", "55,900원") },
      { ...observation, fact: sample.fact.replace("표시돼", "표시되는지는 불분명해") },
      { ...observation, code: [{ ...code[0], line: 999 }] },
      { ...observation, rules: [{ ...rule, sources: [] }] },
      { ...observation, rules: [{ ...rule, missing: [] }] },
      { ...observation, rules: [{ ...rule, missing: [sample.missing, "실제 표시 금액 확인"] }] },
      { ...observation, rules: [{ ...rule, missing: [sample.missing + " 및 거래 진위"] }] },
    ]) assert.equal(review([uncertain]).findings.length, 0, uncertain.fact);
    assert.equal(review([]).findings.length, 0);
    assert.equal(review([observation], false).findings.length, 0);
    assert.equal(review([observation, { ...observation, rules: [{ ...rule, verdict: "excluded", missing: [] }] }]).findings.length, 0);
  }
});

test("live ZIP inspector distinguishes issues from corrected versions at the right page", {
  skip: process.env.LIGHTER_TEST_LIVE_ZIP !== "1", timeout: 180_000,
}, async () => {
  const { inspectScope } = await import("../lib/server/inspect-scope.ts");
  const { personalEvidenceVersion } = await import("../lib/server/personal-evidence.ts");
  for (const corrected of [false, true]) {
    const saved = await record({
      "pass.html": `<main><h1>공유 인쇄실 이용권</h1>
<fieldset><legend>이용권 선택</legend>
<label><input type="radio" name="rate">소책자 매달 8,300원</label>
<label><input type="radio" name="rate" ${corrected ? "" : "checked"}>대형 인쇄 매달 21,500원</label>
</fieldset></main>`,
      "ledger.html": `<main><h1>거래 기록</h1><table>
<tr><td>3월 2일</td><td>인쇄권 무료 이용 등록</td><td>0원</td></tr>
<tr><td>3월 16일</td><td>인쇄권 정기 청구</td><td>21,500원</td></tr>
</table>${corrected ? "<p>3월 12일 유료 전환 안내 메일 발송 완료 · 21,500원</p><p>3월 13일 유료 전환 동의 완료 · 21,500원</p>" : ""}</main>`,
    });
    const analysis = await analyzeProject(saved.project, saved.blobs, async () => []);
    const checks = inspectImportScopes({ ...saved, analysis }, { completed: new Map(), limitations: new Map() }, {
      version: async () => personalEvidenceVersion(),
      inspect: body => inspectScope(body, AbortSignal.timeout(65_000)),
    });
    let scope = await checks.next();
    while (!scope.done) scope = await checks.next();
    const actual = scope.value.findings.map(f => [f.file, f.title, f.severity]).sort();
    assert.deepEqual(actual, corrected ? [] : [
      ["ledger.html", "숨은갱신", "yellow"], ["pass.html", "특정옵션의 사전선택", "yellow"],
    ]);
  }
});
