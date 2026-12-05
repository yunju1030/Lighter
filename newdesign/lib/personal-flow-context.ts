import type { CodeGraph, CodeLink, CodeScreen } from "./journey-analysis";
import type { InspectionInput } from "./inspection-input";

const cancel = /해지|탈퇴|구독 취소|cancel|unsubscribe/i;
export function promisesCancellation(trigger: string) {
  return cancel.test(trigger) &&
    !/방법|대안|다른|유지|하지 않|돌아|뒤로|options?|other|keep|back|don't/i.test(trigger) &&
    /계속|진행|확정|완료|신청|^\s*(?:구독\s*)?(?:해지|탈퇴)\s*$|continue|confirm|proceed|finish|unsubscribe/i.test(trigger);
}

function pageRole(screen: CodeScreen) {
  const label = screen.heading + " " + screen.title;
  if (cancel.test(label) && /완료|됐|되었|complete|success|done/i.test(label)) return "cancel-completion-ui";
  if (/요금제 선택|요금제를 선택|이용권 선택|choose (?:a )?plan|subscription plans/i.test(label)) return "plan-selection";
  if (cancel.test(label)) return "cancellation-step";
  if (/결제|checkout|payment/i.test(label)) return "checkout";
  if (/가입|sign[ -]?up|registration/i.test(label)) return "signup";
  if (/내 계정|멤버십 관리|my account/i.test(label)) return "account";
  return "unspecified";
}

export function buildPersonalFlowContext(graph: CodeGraph, journey: InspectionInput["journey"], grouping: "code" | "ai") {
  const pages = new Map(graph.screens.map((page) => [page.id, page]));
  const stepIds = new Set(journey.steps.map(({ screen }) => screen));
  const outgoingByScreen = Map.groupBy(graph.links, ({ from }) => from);
  const incomingByScreen = Map.groupBy(graph.links, ({ to }) => to);
  function shape(edge: CodeLink) {
    const target = edge.to ? pages.get(edge.to) : undefined;
    const returnEdge = target && outgoingByScreen.get(target.id)?.find(({ to }) => to === edge.from);
    return {
      id: edge.id, trigger: edge.trigger, from: pages.get(edge.from)?.path ?? "", to: target?.path,
      targetRole: target && pageRole(target), state: edge.state, condition: edge.condition, role: edge.role, kind: edge.kind,
      evidence: { file: edge.evidence.file, line: edge.evidence.line },
      returnPath: returnEdge && { id: returnEdge.id, trigger: returnEdge.trigger, file: returnEdge.evidence.file, line: returnEdge.evidence.line },
    };
  }
  const bounded = (links: CodeLink[]) => links.slice(0, 12).map(shape);
  return {
    grouping,
    steps: journey.steps.map(({ screen, file }) => {
      const page = pages.get(screen);
      const incoming = [...(incomingByScreen.get(screen) ?? [])];
      const outgoing = [...(outgoingByScreen.get(screen) ?? [])];
      const priority = (edge: CodeLink) => Number(cancel.test(edge.trigger)) * 2 + Number(edge.role === "forward" || edge.role === "branch");
      outgoing.sort((a, b) => priority(b) - priority(a));
      const purpose = cancel.test(journey.name) ||
        [...incoming, ...outgoing].some(({ trigger }) => cancel.test(trigger)) ? "cancel"
        : /가입|sign[ -]?up/i.test(journey.name) ? "signup"
        : /결제|구매|checkout|purchase/i.test(journey.name) ? "purchase" : "infer-from-evidence";
      return {
        file, purpose, roleHint: page ? pageRole(page) : "unspecified", heading: page?.heading ?? "",
        incoming: bounded(incoming.sort((a, b) => Number(stepIds.has(b.from)) - Number(stepIds.has(a.from)))),
        choices: bounded(outgoing), truncated: incoming.length > 12 || outgoing.length > 12,
      };
    }),
  };
}

export type PersonalFlowContext = ReturnType<typeof buildPersonalFlowContext>;

export function flowBehavior(context: PersonalFlowContext | undefined) {
  return context?.steps.flatMap((step) => {
    if (step.purpose !== "cancel") return step.choices.map(({ trigger, condition, state }) => [trigger, condition, state].join(" "));
    const outcomes = step.choices.filter(({ trigger }) => cancel.test(trigger));
    return outcomes.flatMap(({ trigger, condition, targetRole, state, returnPath }) => [
      trigger, condition, state,
      targetRole === "plan-selection" ? "해지 계속 버튼이 요금제 선택으로 돌아감 해지 차단 추가 단계" :
        targetRole === "cancel-completion-ui" ? "해지 완료 화면으로 이동 해지 선택 가능" : "해지 경로",
      outcomes.some((choice) => choice.targetRole === "cancel-completion-ui") ? "별도 해지 선택 건너뛰기 가능" : "",
      returnPath ? "다른 화면을 거쳐 같은 단계로 다시 돌아오는 연결" : "",
    ].filter(Boolean));
  }).join(" ") ?? "";
}

export function cancellationChecks(context: PersonalFlowContext | undefined) {
  return cancellationRoutes(context).filter(({ outcome }) => outcome === "redirect").map(({ step, edge, alternatives, incomplete }) => {
    const alternative = alternatives[0];
    const path = [step.file, "“" + edge.trigger + "” → " + edge.to, "(" + edge.evidence.file + ":" + edge.evidence.line + ")"].join(" · ");
    const loop = edge.returnPath ? " “" + edge.returnPath.trigger + "”를 누르면 이 화면으로 돌아옵니다 (" +
      edge.returnPath.file + ":" + edge.returnPath.line + ")." : "";
    return path + "." + loop + " " + (alternative
      ? "같은 화면의 “" + alternative.trigger + "” → " + alternative.to + " 경로도 코드에서 확인됩니다. 실제 화면에서 각 선택지에 접근할 수 있는지 확인해 주세요."
      : "확인한 경로에서 완료 화면으로 바로 이어지는 다른 버튼을 찾지 못했습니다. 후속·우회 경로를 확인해 주세요.") +
      (incomplete ? " 일부 선택지가 생략됐거나 목적지를 해석하지 못했습니다." : "");
  });
}

export function cancellationRoutes(context: PersonalFlowContext | undefined) {
  return context?.steps.flatMap((step) => {
    const alternatives = step.choices.filter(({ targetRole }) => targetRole === "cancel-completion-ui");
    const incomplete = step.truncated || step.choices.some(({ to, state, condition }) =>
      (!to && !state) || /실행 시 결정|동적 값/.test(condition));
    return step.choices.flatMap((edge) => {
      if (!cancel.test(edge.trigger) || !edge.to) return [];
      const outcome = edge.targetRole === "plan-selection" ? "redirect" :
        edge.targetRole === "cancel-completion-ui" ? "completion-screen" : null;
      return outcome ? [{ step, edge, alternatives: alternatives.filter(({ id }) => id !== edge.id), outcome, incomplete }] : [];
    });
  }) ?? [];
}

export function citesCancellationRedirect(context: PersonalFlowContext | undefined,
  code: { file: string; line: number; connectionId: string; text?: string }[]) {
  return cancellationRoutes(context).find(({ outcome, step, edge, alternatives }) => {
    if (outcome !== "redirect") return false;
    const choices = [edge, ...alternatives];
    const relevant = new Set([step.file, edge.to, edge.returnPath?.file, ...step.incoming.map(({ from }) => from),
      ...choices.flatMap(({ to, evidence }) => [to, evidence.file])]);
    return code.some(({ file, line, connectionId }) => file === step.file ||
      choices.some(({ id, evidence }) => id === connectionId || (evidence.file === file && evidence.line === line))) &&
      code.every(({ file, text }) => relevant.has(file) && !/\b(?:required|disabled|preventDefault|reportValidity)\b/i.test(text ?? ""));
  });
}

export function citesCancellationEntryOnly(context: PersonalFlowContext | undefined,
  code: { file: string; line: number; connectionId: string; text: string }[]) {
  if (!code.length) return false;
  return context?.steps.some(({ roleHint, incoming }) => roleHint === "cancellation-step" &&
    incoming.some(({ id, trigger, kind, condition, evidence }) => kind === "html" && cancel.test(trigger) && !condition &&
      code.every(({ file, line, connectionId, text }) => file === evidence.file &&
        (id === connectionId || line === evidence.line) && !/\b(?:hidden|inert|disabled|aria-hidden|display\s*:\s*none)\b/i.test(text)))) ?? false;
}

export function citesDirectCancellationOnly(context: PersonalFlowContext | undefined, code: { file: string; text?: string }[]) {
  return context?.steps.some((step) => {
    const choices = step.choices.filter(({ trigger }) => cancel.test(trigger));
    const direct = choices.length > 0 && choices.every(({ targetRole, condition, state }) =>
      targetRole === "cancel-completion-ui" && !condition && !state);
    if (!direct || step.truncated) return false;
    const supportingFiles = new Set([step.file, ...step.incoming.map(({ from }) => from),
      ...choices.flatMap(({ to, evidence }) => [to, evidence.file])]);
    const guard = /\b(?:if\s*\(|disabled|required|preventDefault|reportValidity|setTimeout|confirm\s*\(|hidden|alert\s*\()/i;
    return code.some(({ file }) => file === step.file || choices.some(({ evidence }) => file === evidence.file)) &&
      code.every(({ file, text }) => supportingFiles.has(file) && !guard.test(text ?? ""));
  }) ?? false;
}
