import patterns from "../../app/library-patterns.json";
import { attr, displayed, elements, inspectPage, parseMarkup, textOf, type Element } from "../../app/website/inspection";
import type { ScreenId } from "./domain";
import type { SavedProject } from "./import-project";
import type { FlowInspectionResult, InspectionCodeCitation } from "./inspection-result";
import { trialRenewalFinding } from "./trial-renewal";
import { personalCriteriaVersion, personalType } from "./personal-criteria";
import { cancellationRoutes, citesCancellationEntryOnly, citesCancellationRedirect, citesDirectCancellationOnly, promisesCancellation, type PersonalFlowContext } from "./personal-flow-context";
import { controlLocation, type InspectionInput } from "./inspection-input";
import { resolveLocal } from "./preview-navigation";
import { inspectCheckoutSignals } from "./personal-checkout-signals";
import { verifySurveyGuard } from "./personal-survey";

export const officialTypes = new Set(patterns.map(({ name }) => name));
export type PersonalFinding = {
  id: string; title: string; severity: "red" | "yellow"; fact: string; check: string;
  screen?: ScreenId; file?: string; offset?: number; steps?: string[];
  audit?: {
    typeId: string; criterionVersion: string; rationale: string; contributions: ("static" | "ai")[];
    evidence: { file: string; line: number; text: string }[];
    comparedCaseIds: string[]; citedCaseIds: string[]; ruleIds: string[];
    connectionIds?: string[];
  };
};
export type PersonalResult = { version: string; key: string; findings: PersonalFinding[]; error?: string; followUp?: string[]; coverageNotes?: string[] };
export type PersonalImportReview = {
  findings: PersonalFinding[]; flows: PersonalFinding[][];
  limitations?: { name: string; index: number; items: string[]; coverageNotes?: string[] }[];
  criterionVersion?: string;
  evidenceVersion?: string;
  excluded?: { file?: string; reason: string; title?: string; offset?: number }[];
  navigation?: { index: number; file: string; action: string; destination: string; outcome: string;
    alternative: string; incomplete: boolean; evidence: string }[];
  decisions?: { index: number; initialCaseIds: string[]; comparedCaseIds: string[]; discardedObservations: number;
    coverage: "complete" | "limited"; entries: PersonalDecision[] }[];
};

export type PersonalDecision = { fact: string; ruleId?: string; disposition: "finding" | "follow-up" | "excluded"; reason: string };

const titles: Record<string, string> = {
  "2": "순차공개 가격책정", "3": "특정옵션의 사전선택", "10": "취소·탈퇴 등의 방해",
  "cancel_friction": "취소·탈퇴 등의 방해", "cancel_channel": "취소·탈퇴 등의 방해", choice_hierarchy: "잘못된 계층구조",
  cancel_discoverability: "취소·탈퇴 등의 방해", repeated_interference: "반복간섭",
  withdrawal_disclosure: "숨겨진 정보", withdrawal_misstatement: "숨겨진 정보",
};

export async function inspectPersonalPages(record: SavedProject, index: number | null) {
  const screens = index === null ? record.project.screens.map(({ id }) => ({ screen: id })) : record.analysis?.journeys[index]?.steps ?? [];
  const versions = new Map(record.project.versions.map((item) => [item.id, item]));
  const files = new Map(record.project.files.map((item) => [item.path, item]));
  const graph = new Map(record.analysis?.graph.screens.map((item) => [item.id, item]));
  const pageFiles = new Map(record.project.pages.map(({ id, entryFileId }) => [id, entryFileId]));
  const screenPages = new Map(record.project.screens.map(({ id, pageId }) => [id, pageFiles.get(pageId)]));
  const byId = new Map(record.project.files.map((file) => [file.id, file]));
  const findings: PersonalFinding[] = [];
  const unresolved: { screen: ScreenId; item: string; file: string; offset?: number; title?: string; coverage?: true }[] = [];
  const excluded: { file: string; reason: string }[] = [];
  const hashes = [];
  for (const { screen } of screens) {
    const file = files.get(graph.get(screen)?.path ?? "") ?? byId.get(screenPages.get(screen)!);
    const version = file && versions.get(file.originalVersionId);
    const blob = version && record.blobs[version.bytesRef];
    if (!file || !blob || blob.size > 512_000) {
      if (index === null) throw new Error("검사할 HTML 파일을 읽을 수 없거나 파일이 너무 큽니다.");
      continue;
    }
    const source = await blob.text();
    hashes.push({ screen, file: file.path, source });
    const document = parseMarkup(source);
    const inspected = inspectPage(source, document);
    if (inspected.limitation) unresolved.push({ screen, file: file.path, coverage: true, item: `${file.path} · ${inspected.limitation}` });
    const detected = inspected.findings;
    const nodes = elements(document);
    if (!inspected.limitation) {
      const page = { screen, file: file.path, source };
      const renewal = trialRenewalFinding(page, nodes);
      if (renewal) findings.push(renewal);
      findings.push(...inspectCheckoutSignals(page, nodes));
    }
    for (const item of detected) {
      const timer = item.typeId === "time-limit" && /특가|할인|세일|sale|discount/i.test(item.label);
      const title = timer ? "거짓 할인" : titles[item.typeId];
      const control = item.typeId === "3" ? nodes.find((node) => node.sourceCodeLocation?.startOffset === item.offset) : undefined;
      const controlId = control && attr(control, "id");
      const labels = control ? nodes.filter((node) => node.tagName === "label" &&
        ((controlId && attr(node, "for") === controlId) || elements(node).includes(control))) : [];
      const offset = labels.length === 1 ? labels[0].sourceCodeLocation?.startOffset ?? item.offset : item.offset;
      if (timer || item.typeId === "2" || (item.typeId === "3" && item.severity !== "red")) {
        const detail = timer ? "표시된 시간이 할인 종료와 일치하는지, 새로고침 시 시간이 초기화되는지 확인해 주세요."
          : item.typeId === "2" ? "필수 비용이 구매 첫 화면부터 표시됐는지 확인해 주세요."
          : "사용자가 선택하기 전에도 이 유료 옵션이 활성화돼 있었는지 확인해 주세요.";
        unresolved.push({ screen, file: file.path, offset, title, item: `${file.path} · “${item.label}” ${detail}` });
        continue;
      }
      if (!title || !officialTypes.has(title)) {
        excluded.push({ file: file.path, reason: "정적 단서를 팀의 공식 13개 유형에 직접 연결할 근거가 없습니다." });
        continue;
      }
      findings.push({
        id: screen + ":" + item.id, screen, file: file.path, offset, title,
        severity: item.severity,
        fact: `“${item.label}” ${item.reason}`,
        check: patterns.find(({ name }) => name === title)?.improvement ?? "",
        audit: { typeId: personalType(title)!.id, criterionVersion: personalCriteriaVersion, rationale: item.reason,
          contributions: ["static"], evidence: [{ file: file.path, line: item.line, text: item.label }],
          comparedCaseIds: [], citedCaseIds: [], ruleIds: ["official:" + personalType(title)!.officialId, "static:" + item.typeId] },
      });
    }
  }
  return { findings, hashes, unresolved, excluded };
}

type ReviewPage = { screen: ScreenId; file: string; source: string };
type ReviewAnchor = { screen: ScreenId; file: string; offset: number };

// An unresolved external record can qualify the priority of an observed UI state.
// Keep an uncertain source, an unrelated question, or the absence of an agent observation unresolved.
function observedHistoryRisk(candidate: PersonalFinding, fact: string, rationale: string, missing: string[], verified: InspectionCodeCitation[]) {
  const proof = candidate.audit?.evidence ?? [];
  const plan = candidate.audit?.ruleIds.includes("personal:highest-plan-default");
  const renewal = candidate.audit?.ruleIds.includes("personal:trial-to-paid-history");
  if ((!plan && !renewal) || candidate.severity !== "yellow" || !missing.length) return false;
  const subject = plan ? /이전|기존|직전|직접|미리|과거|저장|복원|선택\s*이력/ : /고지|통지|안내|동의|알림/;
  // Accept only questions about prior choice or pre-conversion consent/notice.
  // Unfamiliar or mixed questions still go to follow-up instead of being guessed.
  const vocabulary = new Set(("가입 시점 이전 직전 당시 기존 실제 별도 일괄 사전 기록 이력 로그 내역 근거 여부 자료 정보 확인 필요 관련 또는 및 언제 어떤 이용자 사용자 고객 회원 화면 최초 처음 전 후 시 했 받았 있었 이루어졌 해 주세요 " +
    (plan ? "요금제 등급 선택 선택값 고른 골랐는지 직접 과거 미리 저장 복원 반영 방문 접속"
      : "무료 체험 종료 만료 유료 전환 첫 자동 정기 결제 청구 고지 통지 안내 알림 동의 명시적 약관 메일 이메일 발송 수신 기간 이내 사이 무료체험 유료전환 정기결제")).split(" "));
  const suffix = /(?:했는지|받았는지|되었는지|됐는지|이었는지|였는지|되는지|는지|인지|해요|합니다|했|한|된|적인|에서|으로|여부|이|가|을|를|의|은|는|와|과|나|만|도|전|에|로)$/u;
  if (renewal && missing.some(note => /(?:전환|결제|청구|갱신)(?:이|가)?\s*(?:이후|후|뒤)|사후/.test(note))) return false;
  if (!missing.every(note => subject.test(note) && (note.match(/[\p{L}\p{N}]+/gu) ?? []).every(word =>
    vocabulary.has(word) || vocabulary.has(word.replace(suffix, "")) || (!plan && /^\d+일$/.test(word))))) return false;

  const cited = verified.filter(code => proof.some(item => item.file === code.file && item.line === code.line));
  const amounts = (text: string) => [...text.matchAll(/([\d,]+)\s*원/g)].map(match => Number(match[1].replaceAll(",", "")));
  const price = Math.max(...amounts(candidate.fact));
  if (!(price > 0)) return false;
  const asserted = fact.split(/다만|하지만|그러나|[.!?](?:\s|$)/).find(part =>
    amounts(part).includes(price) && (plan ? /기본|사전|미리|초기|처음부터|checked/i.test(part) && /선택|체크|checked/i.test(part)
      : amounts(part).includes(0) && /무료\s*체험/.test(part) && /정기\s*결제|유료\s*(?:전환|결제)/.test(part) && /내역|영수증|명세|거래\s*기록/.test(part)));
  if (!asserted || !/표시|나란히|나타나|기록돼|기록되|선택돼|선택되어|체크돼|체크되어|체크된|선택된/.test(asserted) || /아니|않|불명|불분명|모호|예시|가정|추정|가능성|확인해야|확인이\s*필요|확인할\s*수\s*없|단정|확인되지/.test(asserted)) return false;
  // The model may qualify consent/choice, but must not dispute the billed rows or selected state itself.
  if (/(?:결제\s*(?:기록|내역)|정기\s*결제|기본\s*(?:선택|체크)|선택\s*상태)(?:[이가은는을를]\s*)?(?:아니|없|불명|해제|확인되지|확인할\s*수\s*없)|(?:예정|예상|예시|가상)\s*(?:내역|명세|금액)만|(?:직접\s*(?:고른|선택한)|(?:선택|동의|고지|안내)\s*(?:복원|완료))\s*(?:기록|이력)(?:이|을)?\s*확인(?:돼|됐|했)/.test(fact + " " + rationale)) return false;
  if (plan) {
    const selected = asserted.search(/(?:기본|미리|사전|초기)\s*(?:값|상태)?[^,.!?]{0,20}?(?:선택|체크)|checked/i);
    if (selected < 0) return false;
    const namedPrice = amounts(asserted.slice(0, selected)).at(-1) ?? amounts(asserted.slice(selected))[0];
    return namedPrice === price && cited.some(({ text }) => /[\s<]checked(?:[\s=>/]|$)/i.test(text));
  }
  const entries = asserted.split(/(?=무료\s*체험|정기\s*결제|유료\s*결제)/);
  return entries.some(part => /^무료\s*체험/.test(part) && amounts(part)[0] === 0) &&
    entries.some(part => /^(?:정기|유료)\s*결제/.test(part) && amounts(part)[0] === price) &&
    [0, price].every(amount => cited.some(({ text }) => amounts(text).includes(amount)));
}

export function adjudicatePersonalFlow(result: FlowInspectionResult, journey: InspectionInput["journey"],
  sourcePages: ReviewPage[], staticFindings: PersonalFinding[], comparedCaseIds: string[],
  context?: PersonalFlowContext, sources: InspectionInput["sources"] = []) {
  const coverageNotes = new Set<string>();
  const proposals: { targetKey: string; finding: PersonalFinding; decision: PersonalDecision }[] = [];
  const rejectedTargets = new Set<string>();
  // A question repeated in the scope summary and on its cited marker only needs one home.
  const ruleQuestions = new Set(result.observations.flatMap(({ rules }) => rules.flatMap(rule => rule.missing.map(s => s.trim()))));
  const followUp = new Set<string>();
  for (const item of result.missing) {
    const note = item.trim();
    if (note && !ruleQuestions.has(note)) coverageNotes.add(note);
  }
  const excluded: { file: string; reason: string; offset?: number; title?: string }[] = [];
  const decisions: PersonalDecision[] = [];
  const addressed = new Set<string>();
  const pages = new Map(sourcePages.map((page) => [page.file, { ...page, lines: page.source.split(/\r\n?|\n/) }]));
  const markup = new Map<string, Element[]>();
  for (const observation of result.observations) {
    const follow = (reason: string, ruleId?: string) => {
      followUp.add(observation.fact + " · " + reason);
      decisions.push({ fact: observation.fact, ruleId, disposition: "follow-up", reason });
    };
    const incomplete = (reason: string, ruleId?: string) => {
      coverageNotes.add(reason);
      decisions.push({ fact: observation.fact, ruleId, disposition: "follow-up", reason });
    };
    if (!observation.rules.length) incomplete("검사 중 일부 관찰을 판정 기준과 연결하지 못했어요.");
    // The service resolves citation IDs. Verify their text against this ZIP before linking a finding to its working copy.
    const verified = observation.code.filter((code) => {
      const excerpt = code.text.trim();
      if (!excerpt || !Number.isSafeInteger(code.line) || code.line < 1) return false;
      const page = pages.get(code.file);
      if (page) return page.lines[code.line - 1]?.includes(excerpt);
      return sources.some((item) => item.connectionId === code.connectionId && item.excerpts.some((part) =>
        part.file === code.file && part.lines.some(({ line, text }) => line === code.line && text.includes(excerpt))));
    });
    const anchorFor = (code: InspectionCodeCitation) => {
      const page = pages.get(code.file);
      if (page) {
        if (!markup.has(page.file)) markup.set(page.file, elements(parseMarkup(page.source)));
        return citationElement(page, markup.get(page.file)!, code, observation.fact);
      }
      // A script can be shared by several pages. Only the original, cited connection identifies its control.
      const edge = [...journey.transitions, ...journey.branches].find(({ id }) => id === code.connectionId);
      if (!edge) return;
      const fromPage = sourcePages.find(({ screen }) => screen === edge.from);
      const control = fromPage && controlLocation(fromPage.file, fromPage.source, edge.trigger);
      if (fromPage && control) return { screen: fromPage.screen, file: fromPage.file, offset: control.offset };
    };
    const anchor = verified.map(anchorFor).find((item) => item !== undefined);
    const citedFiles = new Set(verified.map(({ file }) => file));
    const citedSteps = journey.steps.filter(({ file, screen }) => citedFiles.has(file) || screen === anchor?.screen).map(({ label }) => label);
    for (const rule of observation.rules) {
      const type = personalType(rule.ruleId);
      if (!type) {
        incomplete("검사 중 일부 관찰을 판정 기준과 연결하지 못했어요.", rule.ruleId);
        continue;
      }
      const candidates = staticFindings.filter((item) => item.audit?.typeId === type.id);
      const anchored = anchor && candidates.find((item) => item.screen === anchor.screen && item.offset === anchor.offset);
      const related = candidates.filter((item) => verified.some((code) =>
        item.audit?.connectionIds?.includes(code.connectionId) ||
        item.audit?.evidence.some((evidence) => code.file === evidence.file && code.line === evidence.line &&
          (item.fact === observation.fact || evidence.text.length > 3 && (observation.fact.includes(evidence.text) || code.text.includes(evidence.text))))));
      const grounded = verified.length > 0 && verified.length === observation.code.length;
      const rationale = rule.rationale?.trim();
      const externalRisks = grounded && rationale && rule.verdict === "unconfirmed"
        ? candidates.filter(candidate => observedHistoryRisk(candidate, observation.fact, rationale, rule.missing, verified)) : [];
      const corroborated = anchored ?? (related.length === 1 ? related[0] : undefined) ?? (externalRisks.length === 1 ? externalRisks[0] : undefined);
      const externalCheck = externalRisks.length === 1 && corroborated === externalRisks[0];
      const target = corroborated ?? anchor;
      const targetKey = target?.screen && target.offset !== undefined ? JSON.stringify([target.screen, target.offset, rule.ruleId]) : undefined;
      if (grounded && corroborated) addressed.add(corroborated.id);
      if (rule.verdict === "excluded") {
        const reason = rationale || observation.fact;
        if (targetKey && target?.file && target.offset !== undefined && grounded && rationale && !rule.missing.length && rule.checked.length && rule.sources.length) {
          rejectedTargets.add(targetKey);
          excluded.push({ file: target.file, offset: target.offset, title: type.name, reason });
        } else {
          excluded.push({ file: verified[0]?.file ?? journey.name, reason });
        }
        decisions.push({ fact: observation.fact, ruleId: rule.ruleId, disposition: "excluded", reason });
        continue;
      }
      if (!externalCheck && (rule.verdict !== "matched" || rule.missing.length)) {
        if (grounded && rule.missing.length) follow([...new Set(rule.missing)].join(" "), rule.ruleId);
        else incomplete("검사 결과 일부는 어떤 근거를 더 살펴봐야 하는지 특정하지 못했어요.", rule.ruleId);
        continue;
      }
      if (!corroborated && type.id === "3.1" && citesDirectCancellationOnly(context, observation.code)) {
        follow("코드상 해지 버튼은 완료 화면으로 이동합니다. 방해 조건과 실제 해지 처리는 별도 근거로 확인해 주세요.", rule.ruleId);
        continue;
      }
      if (!corroborated && type.id === "3.1" && (rule.ruleId === "cancel_friction" || rule.ruleId.startsWith("official:"))) {
        const redirect = citesCancellationRedirect(context, observation.code);
        if (redirect) {
          follow("버튼과 목적지의 불일치는 확인했습니다. " + (redirect.alternatives.length
            ? "완료 화면으로 이어지는 다른 선택지의 노출과 접근성, 우회 부담을 확인해 주세요."
            : "확인한 범위에서 완료로 바로 이어지는 대체 버튼을 찾지 못했습니다. 다른 경로, 추가 부담과 단계의 필요성을 확인해 주세요."), rule.ruleId);
          continue;
        }
      }
      const unobstructedEntry = rule.ruleId === "cancel_discoverability" &&
        (citesCancellationEntryOnly(context, observation.code) || (/명확히|쉽게|잘 보|눈에 띄/.test(observation.fact) &&
        !/않|어렵|숨기|숨겨|제한|막히|겉보기|다만|그러나/.test(observation.fact)));
      const channelAvailable = rule.ruleId === "cancel_channel" && /웹|전자|온라인/.test(observation.fact) &&
        /(?:전화|상담)(?:를|을)?\s*(?:할\s*)?필요(?:가|는)?\s*없|(?:전화|상담)(?:를|을)?\s*(?:거치지|요구하지)\s*않/.test(rationale ?? observation.fact) &&
        !/다만|그러나|중단|연결되지/.test(observation.fact);
      if (unobstructedEntry || channelAvailable) {
        excluded.push({ file: verified[0]?.file ?? journey.name, reason: observation.fact });
        decisions.push({ fact: observation.fact, ruleId: rule.ruleId, disposition: "excluded", reason: "관찰된 진입이나 채널 자체에 장벽이 확인되지 않았습니다." });
        continue;
      }
      if (!corroborated && rule.ruleId === "cancel_friction" && citedSteps.length < 2) {
        follow("가입과 해지 단계의 차이 및 이 단계의 필요성을 확인해 주세요.", rule.ruleId);
        continue;
      }
      if (/(?:위반(?:이|은|에 해당하는 것이)\s*아니|문제(?:점)?(?:가|는|이)\s*없|(?:장벽|방해|반복간섭)(?: 요소)?(?:이|가|은|는)\s*(?:없|관찰되지 않|확인되지 않))/
          .test(`${observation.fact} ${rationale ?? ""}`)) {
        follow("모델의 유형 판단과 설명이 달라 실제 적용 조건을 추가로 확인해 주세요.", rule.ruleId);
        continue;
      }
      if (!targetKey || !target?.screen || !target.file || target.offset === undefined || !grounded ||
        !rationale || !rule.checked.length || !rule.sources.length) {
        incomplete("일부 관찰은 원본 코드에서 해당 요소와 판정 기준을 함께 확인하지 못해 표시하지 않았어요.", rule.ruleId);
        continue;
      }
      const severity = !externalCheck && rule.severity === "red" ? "red" : "yellow";
      const staticAudit = corroborated?.audit;
      const evidence = [...verified.map(({ file, line, text }) => ({ file, line, text })), ...(staticAudit?.evidence ?? [])];
      const decision: PersonalDecision = { fact: observation.fact, ruleId: rule.ruleId, disposition: "finding", reason: rationale };
      decisions.push(decision);
      const finding: PersonalFinding = {
        id: corroborated?.id ?? `${target.screen}:ai:${type.appId}:${target.offset}`, title: type.name, severity,
        screen: target.screen, file: target.file, offset: target.offset, fact: externalCheck ? corroborated!.fact : observation.fact, steps: citedSteps,
        check: (!externalCheck && severity === "yellow" && rule.nextCheck?.trim()) || corroborated?.check || patterns.find(({ name }) => name === type.name)?.improvement || rationale,
        audit: { typeId: type.id, criterionVersion: personalCriteriaVersion, rationale, contributions: staticAudit ? ["static", "ai"] : ["ai"],
          evidence: [...new Map(evidence.map((item) => [JSON.stringify([item.file, item.line, item.text]), item])).values()],
          comparedCaseIds, citedCaseIds: (rule.caseIds ?? []).filter((id) => comparedCaseIds.includes(id)),
          ruleIds: [...new Set([rule.ruleId, ...rule.checked.map(({ id }) => id), ...(staticAudit?.ruleIds ?? [])])],
          connectionIds: [...new Set([...verified.map(({ connectionId }) => connectionId).filter((id) => !id.startsWith("page:")),
            ...(staticAudit?.connectionIds ?? [])])] },
      };
      proposals.push({ targetKey, finding, decision });
    }
  }
  const findings = proposals.flatMap(({ targetKey, finding, decision }) => {
    if (!rejectedTargets.has(targetKey)) return [finding];
    decision.disposition = "follow-up";
    decision.reason = "같은 위치와 판정 기준에 적용과 제외가 함께 기록되어 추가 확인이 필요합니다.";
    followUp.add(decision.fact + " · " + decision.reason);
    return [];
  });
  for (const item of staticFindings) {
    if (addressed.has(item.id)) continue;
    const reason = "코드에서 찾은 일부 단서는 AI가 적용 여부를 확인하지 못했어요.";
    coverageNotes.add(reason);
    decisions.push({ fact: item.fact, ruleId: item.audit?.ruleIds[0], disposition: "follow-up", reason });
  }
  return { findings, followUp: [...followUp], coverageNotes: [...coverageNotes], excluded, decisions };
}

export async function inspectCancellationControls(record: SavedProject, journey: import("./inspection-input").InspectionInput["journey"],
  pages: { screen: ScreenId; file: string; source: string }[], context: PersonalFlowContext | undefined) {
  const findings: PersonalFinding[] = [];
  const unresolved: string[] = [];
  const pageByFile = new Map(pages.map((page) => [page.file, page]));
  for (const { step, edge, alternatives, outcome } of cancellationRoutes(context)) {
    if (outcome !== "redirect" || !promisesCancellation(edge.trigger) || edge.condition || edge.state) continue;
    const page = pageByFile.get(step.file);
    const location = page && controlLocation(page.file, page.source, edge.trigger);
    if (!edge.to || !page || !location) {
      unresolved.push(step.file + " · 해지 안내와 실제 목적지가 다르지만 해당 버튼을 하나로 특정하지 못했습니다.");
      continue;
    }
    const alternative = alternatives.find(({ condition, state }) => !condition && !state);
    const sameDestination = step.choices.find(({ id, to, condition, state }) => id !== edge.id && to === edge.to && !condition && !state);
    const fact = "‘" + edge.trigger + "’ 버튼을 누르면 요금제 선택 화면(" + edge.to + ")으로 이동합니다." +
      (edge.returnPath ? " 그 화면에서 ‘" + edge.returnPath.trigger + "’ 링크를 누르면 이 해지 화면으로 돌아옵니다." : "") +
      (alternative ? " ‘" + alternative.trigger + "’ 버튼을 누르면 완료 화면으로 갈 수 있습니다."
        : sameDestination ? " ‘" + sameDestination.trigger + "’ 버튼도 같은 요금제 화면으로 이동합니다."
        : " 확인한 경로에서 완료 화면으로 바로 가는 다른 버튼은 찾지 못했습니다.");
    const finding = conditionFinding("cancel", page, location.line, edge.trigger, fact,
      "해지를 계속하는 버튼이 해지 절차의 다음 단계로 이어지는지 확인해 주세요.", location.offset);
    finding.audit?.evidence.push({ ...edge.evidence, text: edge.trigger + " → " + edge.to });
    if (alternative) finding.audit?.evidence.push({ ...alternative.evidence, text: alternative.trigger + " → " + alternative.to });
    else if (sameDestination) finding.audit?.evidence.push({ ...sameDestination.evidence, text: sameDestination.trigger + " → " + sameDestination.to });
    if (edge.returnPath) finding.audit?.evidence.push({ file: edge.returnPath.file, line: edge.returnPath.line, text: edge.returnPath.trigger + " → " + page.file });
    if (finding.audit) {
      finding.audit.connectionIds = [edge.id];
      finding.audit.ruleIds.push("personal:cancel-intent-redirect");
    }
    findings.push(finding);
  }

  for (const step of context?.steps ?? []) {
    if (step.purpose !== "cancel" || !/(?:해지|탈퇴|cancel|unsubscribe).{0,32}(?:사유|이유|설문|reason|survey)/i.test(step.heading)) continue;
    const page = pageByFile.get(step.file);
    if (!page) continue;
    const nodes = elements(parseMarkup(page.source));
    const radios = nodes.filter((node) => node.tagName === "input" && attr(node, "type") === "radio");
    const radioName = radios[0] && attr(radios[0], "name");
    if (radios.length < 2 || !radioName || radios.some((node) => attr(node, "name") !== radioName || attr(node, "checked") !== undefined)) continue;
    const question = nodes.find((node) => node.tagName === "fieldset" && radios.every((radio) => elements(node).includes(radio)));
    const questionText = question ? textOf(question, 1200) : "";
    if (/본인\s*(확인|인증)|비밀번호|인증\s*(코드|번호)|verify your identity|passcode/i.test(questionText) ||
      /응답하지 않|답하지 않|답변하지 않|응답 거부|응답 안 함|prefer not to (?:say|answer)/i.test(questionText)) continue;
    const preferenceQuestion = /사유|이유|reason|feedback/i.test(questionText) &&
      /가격|요금|사용 빈도|이용 빈도|이용하지|사용하지|콘텐츠|품질|다른 서비스|too expensive|frequency|content|another service/i.test(questionText);
    const buttons = nodes.filter((node) => node.tagName === "button" || node.tagName === "input" && /^(?:button|submit|reset|image)$/.test(attr(node, "type") ?? ""));
    const button = buttons.length === 1 ? buttons[0] : undefined;
    const buttonId = button && attr(button, "id");
    const location = button?.sourceCodeLocation?.startTag;
    const transition = step.choices.find(({ kind, to, evidence }) => kind === "script" && to && evidence.file !== page.file);
    if (transition && step.choices.some(({ id, to, trigger, condition, state }) => id !== transition.id && to &&
      !condition && !state && (to === transition.to || /건너뛰|응답하지 않고|skip/i.test(trigger)))) continue;
    const scripts = nodes.filter((node) => node.tagName === "script");
    const script = scripts.length === 1 && attr(scripts[0], "src");
    const sourcePath = script && resolveLocal(page.file, script)?.path;
    const file = record.project.files.find(({ path }) => path === sourcePath && path === transition?.evidence.file);
    const version = file && record.project.versions.find(({ id }) => id === file.originalVersionId);
    const blob = version && record.blobs[version.bytesRef];
    const stepIndex = journey.steps.findIndex(({ file }) => file === page.file);
    const previous = new Set(journey.steps.slice(0, Math.max(stepIndex, 0)).map(({ file }) => file));
    const links = nodes.filter((node) => ["a", "area"].includes(node.tagName) && attr(node, "href") !== undefined);
    const accountedLinks = links.every((node) => {
      const href = attr(node, "href")!;
      const destination = resolveLocal(page.file, href)?.path;
      const choice = step.choices.find(({ evidence, to }) => evidence.file === page.file && evidence.line === node.sourceCodeLocation?.startLine && to === destination);
      return choice && (previous.has(choice.to!) || choice.role === "menu" || choice.role === "back");
    });
    const registration = [...journey.transitions, ...journey.branches].find(({ id }) => id === transition?.id)?.registration;
    const guard = buttonId && transition?.to && blob && blob.size <= 512_000
      ? verifySurveyGuard(await blob.text(), buttonId, radioName, page.file, transition.to, registration?.line) : undefined;
    if (!guard && button && attr(button, "disabled") === undefined && !/필수|mandatory|required/i.test(questionText)) continue;
    if (!guard || !transition || !location || !button || attr(button, "disabled") === undefined || !accountedLinks ||
      step.truncated || step.choices.some(({ to, state }) => !to && !state) ||
      nodes.some((node) => attr(node, "role") === "button" || node.tagName === "form" ||
        node.attrs.some(({ name }) => /^on/i.test(name)))) {
      unresolved.push(page.file + " · 해지 사유 질문의 진행 차단 또는 이 단계에서 건너뛸 수 있는 경로를 코드에서 확인하지 못했습니다.");
      continue;
    }
    const label = textOf(button) || attr(button, "value") || "다음";
    const confirmed = !!guard.enabled && preferenceQuestion;
    const fact = confirmed
      ? `해지 사유를 고르기 전에는 ‘${label}’ 버튼을 누를 수 없어요. 사유를 골라야 다음 단계로 넘어가고, 설문을 건너뛰는 선택지도 없어요.`
      : `‘${label}’ 버튼은 해지 사유를 선택하기 전에는 작동하지 않아요.`;
    const finding = conditionFinding("cancel", page, location.startLine, page.source.slice(location.startOffset, location.endOffset), fact,
      "사유를 비워도 해지를 마칠 수 있게 해 주세요. 해지 이유는 완료 뒤에 선택 사항으로 물어볼 수 있어요.", location.startOffset);
    finding.severity = confirmed ? "red" : "yellow";
    const legend = question && elements(question).find(({ tagName }) => tagName === "legend");
    const questionLine = legend?.sourceCodeLocation?.startLine;
    if (legend && questionLine) finding.audit?.evidence.push({ file: page.file, line: questionLine, text: textOf(legend) });
    for (const citation of [guard.blocked, guard.enabled, guard.advance]) {
      if (citation) finding.audit?.evidence.push({ file: transition.evidence.file, ...citation });
    }
    if (finding.audit) {
      finding.audit.connectionIds = [transition.id];
      finding.audit.ruleIds.push("personal:cancel-mandatory-reason");
    }
    findings.push(finding);
  }
  return { findings, unresolved };
}

export function inspectJourneyConditions(journey: import("./inspection-input").InspectionInput["journey"],
  pages: { screen: ScreenId; file: string; source: string }[]): PersonalFinding[] {
  const findings: PersonalFinding[] = [];
  const ordered = journey.steps.flatMap(({ file }) => pages.filter((page) => page.file === file));
  const price = /\d[\d,.]*\s*원|[₩$]\s*\d/;
  const feeWords = /필수.{0,24}(?:수수료|비용|요금|리조트피)|(?:수수료|비용|요금|리조트피).{0,24}필수|mandatory fee/i;
  const previous: { page: typeof ordered[number]; amount?: { line: number; text: string }; disclosed: boolean; links: Set<string> }[] = [];
  for (const page of ordered) {
    const nodes = elements(parseMarkup(page.source));
    const visible = nodes.filter((node) => displayed(node) && !/^(?:head|style|script|title|template|noscript)$/.test(node.tagName));
    const links = new Set(visible.flatMap((node) => {
      const href = node.tagName === "a" ? attr(node, "href") : node.tagName === "form" ? attr(node, "action") : undefined;
      const path = href && resolveLocal(page.file, href)?.path;
      return path ? [path] : [];
    }));
    const texts = visible.flatMap((node) => node.childNodes.flatMap((child) =>
      child.nodeName === "#text" && "value" in child && child.value.trim() && child.sourceCodeLocation
        ? [{ line: child.sourceCodeLocation.startLine + (child.value.match(/^\s*/)?.[0].match(/\n/g)?.length ?? 0), text: child.value.trim() }] : []));
    const prior = previous.at(-1);
    if (prior && !prior.links.has(page.file) && !journey.transitions.some((edge) => edge.from === prior.page.screen && edge.to === page.screen)) previous.length = 0;
    const fee = inspectPage(page.source).findings.find((item) => item.typeId === "2" && feeWords.test(item.label));
    const offer = previous.find(({ amount }) => amount);
    if (fee && offer?.amount && previous.every(({ disclosed }) => !disclosed)) {
      const finding = conditionFinding("drip", page, fee.line, fee.label,
        "앞 화면에 상품 가격이 표시됐는데, 필수 비용은 다음 단계에서 처음 안내돼요.",
        "같은 상품을 고를 때 처음 보이는 가격에 이 비용까지 포함해 주세요.", fee.offset);
      finding.audit?.evidence.unshift({ file: offer.page.file, line: offer.amount.line, text: offer.amount.text.slice(0, 300) });
      findings.push(finding);
    }
    previous.push({ page, links, amount: texts.find(({ text }) => price.test(text)), disclosed: feeWords.test(texts.map(({ text }) => text).join(" ")) });
    if (!/해지|탈퇴|취소|cancel|unsubscribe/i.test(journey.name)) continue;
    for (const form of nodes.filter(({ tagName }) => tagName === "form")) {
      if (!attr(form, "action") || attr(form, "novalidate") !== undefined) continue;
      const contents = elements(form);
      const input = contents.find((node) => {
        if (!/^(input|select|textarea)$/.test(node.tagName) || attr(node, "required") === undefined ||
            attr(node, "disabled") !== undefined || !displayed(node) ||
            /^(?:hidden|submit|button|reset|password|email|tel)$/.test(attr(node, "type") ?? "")) return false;
        const id = attr(node, "id");
        const label = nodes.find((item) => item.tagName === "label" &&
          (id && attr(item, "for") === id || elements(item).includes(node)));
        const question = [attr(node, "name"), attr(node, "aria-label"), attr(node, "placeholder"), label && textOf(label)].join(" ");
        return /설문|사유|이유|피드백|survey|feedback|reason/i.test(question);
      });
      const submit = contents.some((node) => (node.tagName === "button" || node.tagName === "input") &&
        (attr(node, "type") ?? "submit") === "submit");
      const alternatives = nodes.some((node) => node.tagName === "a" && (attr(node, "href") === attr(form, "action") ||
        /건너뛰|skip/i.test(page.source.slice(node.sourceCodeLocation?.startOffset ?? 0, node.sourceCodeLocation?.endOffset ?? 0)))) ||
        contents.some((node) => attr(node, "formnovalidate") !== undefined);
      if (!input || !submit || alternatives || !input.sourceCodeLocation || nodes.some((node) => node.tagName === "script")) continue;
      const start = input.sourceCodeLocation.startTag ?? input.sourceCodeLocation;
      findings.push(conditionFinding("cancel", page, start.startLine, page.source.slice(start.startOffset, start.endOffset),
        "해지 사유 설문에 답하지 않으면 다음 단계로 넘어갈 수 없어요.",
        "설문을 선택 사항으로 두고, 답하지 않아도 해지를 마칠 수 있게 해 주세요.", start.startOffset));
    }
  }
  return findings;
}

function conditionFinding(typeId: string, page: { screen: ScreenId; file: string }, line: number, text: string, fact: string, check: string, offset: number): PersonalFinding {
  const type = personalType(typeId)!;
  return { id: `${page.screen}:${type.appId}:${offset}`, title: type.name, severity: "yellow", fact, check, screen: page.screen, file: page.file, offset,
    audit: { typeId: type.id, criterionVersion: personalCriteriaVersion, rationale: fact, contributions: ["static"],
      evidence: [{ file: page.file, line, text: text.slice(0, 300) }], comparedCaseIds: [], citedCaseIds: [], ruleIds: ["official:" + type.officialId] } };
}

function citationElement(page: ReviewPage, nodes: Element[], code: InspectionCodeCitation, fact: string): ReviewAnchor | undefined {
  const candidates = nodes.filter((node) => {
    const start = node.sourceCodeLocation?.startTag;
    if (!start || /^(?:html|head|body|main|script|style|template|link|meta|title|noscript)$/.test(node.tagName)) return false;
    return start.startLine <= code.line && start.endLine >= code.line || node.childNodes.some((child) =>
      child.nodeName === "#text" && "value" in child && child.value.trim() && child.sourceCodeLocation &&
      child.sourceCodeLocation.startLine <= code.line && child.sourceCodeLocation.endLine >= code.line);
  });
  const quoted = candidates.filter((node) => {
    const loc = node.sourceCodeLocation!;
    const label = attr(node, "aria-label") || attr(node, "value") || (loc.startTag && loc.endTag
      ? page.source.slice(loc.startTag.endOffset, loc.endTag.startOffset).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim() : "");
    return label.length >= 2 && label.length <= 160 && fact.includes(label);
  });
  // Nested labels/wrappers can repeat the same visible text. Prefer the actual interactive element.
  const controls = quoted.filter((node) => /^(?:a|button|input|label|select|textarea)$/.test(node.tagName));
  const matches = controls.length ? controls : quoted.length ? quoted : candidates;
  if (matches.length === 1) return { screen: page.screen, file: page.file, offset: matches[0].sourceCodeLocation!.startOffset };
}

export function personalFigmaFindings(review: import("./figma-review").FigmaReview): PersonalFinding[] {
  return review.findings.flatMap((item, index) => {
    const type = Number(item.typeId);
    const title = officialTypes.has(item.title) ? item.title : Number.isInteger(type) ? patterns[type - 1]?.name : undefined;
    return title ? [{ id: "figma:" + index, title, severity: item.severity === "red" ? "red" : "yellow",
      fact: `“${item.evidence}” ${item.reason}`, check: item.verification }] : [];
  });
}
