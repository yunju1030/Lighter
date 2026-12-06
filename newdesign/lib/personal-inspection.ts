import patterns from "../../app/library-patterns.json";
import { attr, elements, inspectPage, parseMarkup, type Element } from "../../app/website/inspection";
import type { ScreenId } from "./domain";
import type { SavedProject } from "./import-project";
import type { FlowInspectionResult, InspectionCodeCitation } from "./inspection-result";
import { personalCriteriaVersion, personalType } from "./personal-criteria";
import { cancellationRoutes, citesCancellationEntryOnly, citesCancellationRedirect, citesDirectCancellationOnly, promisesCancellation, type PersonalFlowContext } from "./personal-flow-context";
import { controlLocation, type InspectionInput } from "./inspection-input";
import { resolveLocal } from "./preview-navigation";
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
export type PersonalResult = { version: string; key: string; findings: PersonalFinding[]; error?: string; followUp?: string[] };
export type PersonalImportReview = {
  findings: PersonalFinding[]; flows: PersonalFinding[][];
  limitations?: { name: string; index: number; items: string[] }[];
  criterionVersion?: string;
  evidenceVersion?: string;
  excluded?: { file?: string; reason: string }[];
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
  const unresolved: { screen: ScreenId; item: string }[] = [];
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
    const inspected = inspectPage(source);
    if (inspected.limitation) unresolved.push({ screen, item: `${file.path} · ${inspected.limitation}` });
    const detected = inspected.findings;
    const nodes = detected.some(({ typeId }) => typeId === "3") ? elements(parseMarkup(source)) : [];
    for (const item of detected) {
      const timer = item.typeId === "time-limit" && /특가|할인|세일|sale|discount/i.test(item.label);
      const title = timer ? "거짓 할인" : titles[item.typeId];
      if (timer || item.typeId === "2" || (item.typeId === "3" && item.severity !== "red")) {
        const detail = timer ? "표시된 시간이 할인 종료와 일치하는지, 새로고침 시 시간이 초기화되는지 확인해 주세요."
          : item.typeId === "2" ? "필수 비용이 구매 첫 화면부터 표시됐는지 확인해 주세요."
          : "사용자가 선택하기 전에도 이 유료 옵션이 활성화돼 있었는지 확인해 주세요.";
        unresolved.push({ screen, item: `${file.path} · “${item.label}” ${detail}` });
        continue;
      }
      if (!title || !officialTypes.has(title)) {
        excluded.push({ file: file.path, reason: "정적 단서를 팀의 공식 13개 유형에 직접 연결할 근거가 없습니다." });
        continue;
      }
      const control = item.typeId === "3" ? nodes.find((node) => node.sourceCodeLocation?.startOffset === item.offset) : undefined;
      const controlId = control && attr(control, "id");
      const labels = control ? nodes.filter((node) => node.tagName === "label" &&
        ((controlId && attr(node, "for") === controlId) || elements(node).includes(control))) : [];
      const offset = labels.length === 1 ? labels[0].sourceCodeLocation?.startOffset ?? item.offset : item.offset;
      findings.push({
        id: screen + ":" + item.id, screen, file: file.path, offset, title,
        severity: item.severity,
        fact: `“${item.label}” ${item.reason}`,
        check: timer ? "표시된 시간이 실제 할인 종료 시점과 일치하는지, 새로고침하거나 다시 방문해도 타이머가 유지되는지 확인해 주세요."
          : title === "순차공개 가격책정" ? "상품을 처음 고르는 화면의 가격과 결제 직전 필수 비용이 포함된 총액을 비교해 주세요."
          : patterns.find(({ name }) => name === title)?.improvement ?? "",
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

export function adjudicatePersonalFlow(result: FlowInspectionResult, journey: InspectionInput["journey"],
  sourcePages: ReviewPage[], staticFindings: PersonalFinding[], comparedCaseIds: string[],
  context?: PersonalFlowContext, sources: InspectionInput["sources"] = []) {
  const proposals: { targetKey: string; finding: PersonalFinding; decision: PersonalDecision }[] = [];
  const rejectedTargets = new Set<string>();
  const followUp = new Set(result.missing);
  const excluded: { file: string; reason: string }[] = [];
  const decisions: PersonalDecision[] = [];
  const addressed = new Set<string>();
  const pages = new Map(sourcePages.map((page) => [page.file, { ...page, lines: page.source.split(/\r\n?|\n/) }]));
  const markup = new Map<string, Element[]>();
  for (const observation of result.observations) {
    const follow = (reason: string, ruleId?: string) => {
      followUp.add(observation.fact + " · " + reason);
      decisions.push({ fact: observation.fact, ruleId, disposition: "follow-up", reason });
    };
    if (!observation.rules.length) follow("공식 판정 기준에 연결할 근거가 부족합니다.");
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
        follow("공식 유형과의 연결을 확인해 주세요.", rule.ruleId);
        continue;
      }
      const candidates = staticFindings.filter((item) => item.audit?.typeId === type.id);
      const anchored = anchor && candidates.find((item) => item.screen === anchor.screen && item.offset === anchor.offset);
      const related = candidates.filter((item) => verified.some((code) =>
        item.audit?.connectionIds?.includes(code.connectionId) ||
        item.audit?.evidence.some((evidence) => code.file === evidence.file && code.line === evidence.line &&
          evidence.text.length > 3 && (observation.fact.includes(evidence.text) || code.text.includes(evidence.text)))));
      const corroborated = anchored ?? (related.length === 1 ? related[0] : undefined);
      const target = corroborated ?? anchor;
      const targetKey = target?.screen && target.offset !== undefined ? JSON.stringify([target.screen, target.offset, rule.ruleId]) : undefined;
      const grounded = verified.length > 0 && verified.length === observation.code.length;
      if (grounded && corroborated) addressed.add(corroborated.id);
      const rationale = rule.rationale?.trim();
      if (rule.verdict === "excluded") {
        const reason = rationale || observation.fact;
        if (targetKey && grounded && rationale && rule.checked.length && rule.sources.length) rejectedTargets.add(targetKey);
        excluded.push({ file: verified[0]?.file ?? journey.name, reason });
        decisions.push({ fact: observation.fact, ruleId: rule.ruleId, disposition: "excluded", reason });
        continue;
      }
      if (rule.verdict !== "matched") {
        follow(rule.missing.join(" ") || rationale || "이 유형의 적용 조건을 추가로 확인해 주세요.", rule.ruleId);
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
        /(?:전화|상담|제한|요구).{0,50}(?:없|않)/.test(rationale ?? observation.fact) &&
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
      if (/(?:정상적?인? (?:절차|동작)|위반.{0,10}아니|문제.{0,10}없|복잡화라기보다|단순한 절차|복잡하지 않|(?:장벽|방해|제한|반복).{0,10}(?:없|관찰되지 않|확인되지 않))/
          .test(`${observation.fact} ${rationale ?? ""}`)) {
        follow("모델의 유형 판단과 설명이 달라 실제 적용 조건을 추가로 확인해 주세요.", rule.ruleId);
        continue;
      }
      if (!targetKey || !target?.screen || !target.file || target.offset === undefined || !grounded ||
        !rationale || !rule.checked.length || !rule.sources.length) {
        follow("적용 기준과 인용한 코드가 가리키는 화면 요소를 확인해 주세요.", rule.ruleId);
        continue;
      }
      if (rule.missing.length) followUp.add(`${observation.fact} · ${rule.missing.join(" ")}`);
      const severity = rule.severity === "red" && !rule.missing.length ? "red" : "yellow";
      const staticAudit = corroborated?.audit;
      const evidence = [...verified.map(({ file, line, text }) => ({ file, line, text })), ...(staticAudit?.evidence ?? [])];
      const decision: PersonalDecision = { fact: observation.fact, ruleId: rule.ruleId, disposition: "finding", reason: rationale };
      decisions.push(decision);
      const finding: PersonalFinding = {
        id: corroborated?.id ?? `${target.screen}:ai:${type.appId}:${target.offset}`, title: type.name, severity,
        screen: target.screen, file: target.file, offset: target.offset, fact: observation.fact, steps: citedSteps,
        check: rule.missing.join(" ") || corroborated?.check || patterns.find(({ name }) => name === type.name)?.improvement || rationale,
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
    const reason = "코드에서 찾은 단서를 AI가 판정 기준에 연결해 확인하지 못했습니다.";
    followUp.add(item.fact + " · " + reason);
    decisions.push({ fact: item.fact, ruleId: item.audit?.ruleIds[0], disposition: "follow-up", reason });
  }
  return { findings, followUp: [...followUp], excluded, decisions };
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
    if (!guard || !transition || !location || !button || attr(button, "disabled") === undefined || !accountedLinks ||
      step.truncated || step.choices.some(({ to, state }) => !to && !state) ||
      nodes.some((node) => attr(node, "role") === "button" || node.tagName === "form" ||
        node.attrs.some(({ name }) => /^on/i.test(name)))) {
      unresolved.push(page.file + " · 해지 사유 질문의 진행 차단 또는 이 단계에서 건너뛸 수 있는 경로를 코드에서 확인하지 못했습니다.");
      continue;
    }
    const fact = "해지 사유를 선택하기 전에는 다음 버튼이 비활성화되며, 확인한 이 단계에는 설문을 건너뛰고 진행하는 선택지가 없습니다.";
    const finding = conditionFinding("cancel", page, location.startLine, "설문 진행 버튼 (초기 disabled)", fact,
      "해지 사유를 답해야 다음 단계로 갈 수 있어요. 이 질문을 선택 사항으로 제공할 수 있는지 확인해 주세요.", location.startOffset);
    finding.audit?.evidence.push({ file: transition.evidence.file, ...guard });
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
  const feeWords = /필수.{0,24}(?:수수료|비용)|(?:수수료|비용).{0,24}필수|mandatory fee/i;
  for (const [index, page] of ordered.entries()) {
    const fee = inspectPage(page.source).findings.find(({ typeId }) => typeId === "2");
    const earlier = ordered.slice(0, index);
    const price = /\d[\d,.]*\s*원|[₩$]\s*\d/;
    const offer = earlier.find(({ source }) => price.test(source));
    if (fee && offer &&
      earlier.every(({ source }) => !feeWords.test(source))) {
      const finding = conditionFinding("drip", page, fee.line, fee.label,
        "앞 단계에 가격이 표시됐으나 필수 비용 문구는 이 단계에서 처음 확인됐습니다.",
        "동일 상품의 첫 표시 가격에 이 비용이 포함되는지 실제 결제에서도 확인해 주세요.", fee.offset);
      const lines = offer.source.split(/\r?\n/);
      const line = lines.findIndex((text) => price.test(text));
      finding.audit?.evidence.unshift({ file: offer.file, line: line + 1, text: lines[line].trim().slice(0, 300) });
      findings.push(finding);
    }
    if (!/해지|탈퇴|취소|cancel|unsubscribe/i.test(journey.name)) continue;
    const nodes = elements(parseMarkup(page.source));
    for (const form of nodes.filter(({ tagName }) => tagName === "form")) {
      if (!attr(form, "action") || attr(form, "novalidate") !== undefined) continue;
      const contents = elements(form);
      const input = contents.find((node) => /^(input|select|textarea)$/.test(node.tagName) && attr(node, "required") !== undefined &&
        attr(node, "disabled") === undefined && !["hidden", "submit", "button", "reset"].includes(attr(node, "type") ?? ""));
      const submit = contents.some((node) => (node.tagName === "button" || node.tagName === "input") &&
        (attr(node, "type") ?? "submit") === "submit");
      const alternatives = nodes.some((node) => node.tagName === "a" && (attr(node, "href") === attr(form, "action") ||
        /건너뛰|skip/i.test(page.source.slice(node.sourceCodeLocation?.startOffset ?? 0, node.sourceCodeLocation?.endOffset ?? 0)))) ||
        contents.some((node) => attr(node, "formnovalidate") !== undefined);
      if (!input || !submit || alternatives || !input.sourceCodeLocation || nodes.some((node) => node.tagName === "script")) continue;
      const start = input.sourceCodeLocation.startTag ?? input.sourceCodeLocation;
      findings.push(conditionFinding("cancel", page, start.startLine, page.source.slice(start.startOffset, start.endOffset),
        "해지 양식에 필수 입력이 있고 같은 페이지에서 확인되는 건너뛰기 경로가 없습니다.",
        "입력이 본인 확인 등 절차에 필요한지, 가입과 해지의 실제 단계에 다른 우회 경로가 있는지 비교해 주세요.", start.startOffset));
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
