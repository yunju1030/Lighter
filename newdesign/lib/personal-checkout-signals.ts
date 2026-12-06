import { attr, displayed, elements, textOf, type Element } from "../../app/website/inspection";
import type { ScreenId } from "./domain";
import { personalCriteriaVersion, personalType } from "./personal-criteria";
import type { PersonalFinding } from "./personal-inspection";

type Page = { screen: ScreenId; file: string; source: string };

function parents(node: Element) {
  const chain = [];
  for (let p = node.parentNode; p && "tagName" in p; p = p.parentNode) chain.push(p);
  return chain;
}

function inspectChoices(nodes: Element[], add: (label: Element, choices: string[], selected: string, proof: number[]) => void) {
  const prices = /(매달|매월|매년|매해|월|연)\s*(\d[\d,]*)\s*원|(\d[\d,]*)\s*원\s*\/\s*(월|년)/;
  const groupMap = new Map<Element, Map<string, Element[]>>();
  const ids = new Map(nodes.map((n) => [attr(n, "id"), n]));
  for (const n of nodes) {
    if (n.tagName !== "input" || attr(n, "type")?.toLowerCase() !== "radio" || !displayed(n) ||
      [n, ...parents(n)].some(p => attr(p, "disabled") !== undefined || attr(p, "aria-disabled") === "true")) continue;
    const name = attr(n, "name");
    if (!name) continue;
    const ancestors = parents(n);
    const owner = attr(n, "form") !== undefined ? ids.get(attr(n, "form")) : ancestors.find(p => p.tagName === "form");
    const groupOwner = owner ?? ancestors.at(-1);
    if (!groupOwner) continue;
    const byName = groupMap.get(groupOwner) ?? new Map<string, Element[]>();
    const group = byName.get(name) ?? [];
    group.push(n);
    byName.set(name, group);
    groupMap.set(groupOwner, byName);
  }
  for (const byName of groupMap.values()) for (const group of byName.values()) {
    if (group.length < 2) continue;
    const chosen = group.filter(n => attr(n, "checked") !== undefined);
    if (chosen.length !== 1) continue;
    const choice = chosen[0];
    const id = attr(choice, "name");
    const field = parents(choice).find(p => p.tagName === "fieldset" || attr(p, "role") === "radiogroup");
    const legend = field?.childNodes.find(n => "tagName" in n && n.tagName === "legend");
    if (!/요금제|이용권|멤버십|구독|플랜|plan|membership|tier|subscription/i.test(
      [id, field && attr(field, "aria-label"), legend && textOf(legend)].join(" "))) continue;
    const options = group.flatMap(n => {
      const label = parents(n).find(p => p.tagName === "label") ?? nodes.find(p =>
        p.tagName === "label" && attr(n, "id") && attr(p, "for") === attr(n, "id"));
      if (!label || !displayed(label)) return [];
      const text = textOf(label);
      const amount = text.match(prices);
      if (!amount) return [];
      const period = /월|달/.test(amount[1] || amount[4]) ? "월" : "연";
      const won = amount[2] || amount[3];
      const priceElement = elements(label).reverse().find(p => p.sourceCodeLocation && textOf(p).includes(amount[0]));
      const name = text.split(/(?:첫\s*(?:달|[0-9]|주)|(?:매달|매월|매년|매해|[월연])\s*\d|\d[\d,]*\s*원)/)[0].trim().slice(0, 44);
      return [{ n, label, won: Number(won.replaceAll(",", "")), amount: period + " " + won + "원", period, name,
        line: priceElement?.sourceCodeLocation?.startLine ?? label.sourceCodeLocation?.startLine }];
    });
    const current = options.find(o => o.n === choice);
    if (!current || !current.won || options.length !== group.length || options.some(o => o.period !== current.period) ||
      !options.some(o => o.won < current.won) || options.some(o => o.n !== choice && o.won >= current.won)) continue;
    const optionsByPrice = options.toSorted((a,b) => a.won - b.won);
    const proof = [choice.sourceCodeLocation?.attrs?.checked?.startLine, ...optionsByPrice.map(o => o.line)]
      .filter((n): n is number => n !== undefined);
    add(current.label, optionsByPrice.map(o => o.amount), [current.name, current.amount].filter(Boolean).join(" · "), proof);
  }
}

const restrictionKinds = [
  { label: "남은 기간의 환불 제한", re: /(?:환불|refund).{0,35}(?:제공하지 않|되지 않|불가|불가능|할 수 없|제한|받을 수 없|not (?:available|provided))|(?:남은|잔여|미사용).{0,26}환불.{0,10}(?:없|안 돼)|non[- ]refundable|no refunds?/i },
  { label: "해지가 적용되는 시점", re: /(?:해지|취소).{0,36}(?:다음|차기).{0,22}(?:갱신|결제|청구).{0,14}(?:적용|종료|효력)|cancellation.{0,40}(?:next billing|end of (?:the )?(?:billing )?period)/i },
];

function closedAround(node: Element) {
  const stack = [node, ...parents(node)];
  return stack.filter((p) => {
    if (p.tagName !== "details" || attr(p, "open") !== undefined) return false;
    const summary = p.childNodes.find(n => "tagName" in n && n.tagName === "summary");
    return !summary || !stack.includes(summary as Element);
  });
}

export function inspectCheckoutSignals(page: Page, nodes: Element[]): PersonalFinding[] {
  const findings: PersonalFinding[] = [];
  const lines = page.source.split(/\r\n?|\n/);
  function textLine(n: Element) {
    const start = n.sourceCodeLocation;
    if (!start) return;
    const label = textOf(n);
    const offset = label && lines.slice(start.startLine - 1, start.endLine).findIndex(line => line.includes(label));
    return typeof offset === "number" && offset >= 0 ? start.startLine + offset : start.startLine;
  }
  function add(typeKey: string, rule: string, severity: PersonalFinding["severity"], anchor: Element, fact: string, check: string, proof: number[]) {
    const offset = anchor.sourceCodeLocation?.startOffset;
    if (offset === undefined) return;
    const type = personalType(typeKey)!;
    findings.push({ id: page.screen + ":" + rule + ":" + offset, title: type.name, screen: page.screen, file: page.file, offset, severity, fact, check,
      audit: { typeId: type.id, criterionVersion: personalCriteriaVersion, rationale: fact, contributions: ["static"], comparedCaseIds: [], citedCaseIds: [],
        ruleIds: ["official:" + type.officialId, rule], evidence: [...new Set(proof)].map(line => ({ file: page.file, line, text: lines[line - 1].trim().slice(0, 300) })) } });
  }

  inspectChoices(nodes, (label, choices, selected, proof) => {
    add("preselect", "personal:highest-plan-default", "yellow", label,
      `${choices.join(", ")} 중 가장 비싼 요금제(${selected})에 기본 체크가 표시돼요. 이용자가 이 등급을 직접 골랐는지는 확인이 필요해요.`,
      "처음 방문했을 때도 이 요금제가 선택돼 있는지 확인하고, 이전에 고른 요금제가 없다면 직접 선택하도록 해 주세요.", proof);
  });

  const action = nodes.find(n => displayed(n) && !closedAround(n).length &&
    (["button", "a"].includes(n.tagName) || attr(n,"role") === "button" || n.tagName === "input" && attr(n,"type") === "submit") &&
    /(?:유료|무료)?\s*체험\s*(?:시작|신청)|(?:구매|결제|구독)(?:\s*(?:확정|완료|시작|신청|진행)|\s*하기|\s*한다)|start (?:my |your |free )?trial|pay now|place order/i.test(
      attr(n, "aria-label") || attr(n, "value") || textOf(n)));
  if (!action) return findings;
  const visible = new Set<string>();
  const hidden = new Map<Element, { kinds: Set<string>; lines: Set<number>; depth: number }>();
  for (const node of nodes) {
    if (!displayed(node) || !/^(?:p|li|div|span|small|strong|section|td|dd|dt|summary)$/.test(node.tagName)) continue;
    // Inline spans may split a sentence; independent blocks must retain their own disclosure state.
    if (node.childNodes.some(child => "tagName" in child && /^(?:details|div|p|li|ul|ol|section|article|dl|table)$/.test(child.tagName))) continue;
    const clause = textOf(node);
    const kinds = restrictionKinds.filter(({ re }) => re.test(clause));
    if (!kinds.length) continue;
    const panels = closedAround(node);
    if (!panels.length) { for (const k of kinds) visible.add(k.label); continue; }
    const outer = panels.at(-1)!;
    const anchor = outer.childNodes.find((n): n is Element => "tagName" in n && n.tagName === "summary");
    if (!anchor || !displayed(anchor) || !node.sourceCodeLocation) continue;
    const evidence = hidden.get(anchor) ?? { kinds: new Set<string>(), lines: new Set<number>(), depth: 0 };
    evidence.depth = Math.max(evidence.depth, panels.length);
    for (const k of kinds) evidence.kinds.add(k.label);
    for (const p of panels) if (p.sourceCodeLocation) evidence.lines.add(p.sourceCodeLocation.startLine);
    const termLine = lines.slice(node.sourceCodeLocation.startLine - 1, node.sourceCodeLocation.endLine)
      .findIndex(line => kinds.some(k => k.re.test(line)));
    evidence.lines.add(node.sourceCodeLocation.startLine + Math.max(0, termLine));
    hidden.set(anchor, evidence);
  }
  for (const [anchor, evidence] of hidden) {
    const missing = [...evidence.kinds].filter(kind => !visible.has(kind));
    if (!missing.length) continue;
    for (const line of [action.sourceCodeLocation?.startLine, textLine(action), textLine(anchor)]) {
      if (line) evidence.lines.add(line);
    }
    add("hidden", "personal:collapsed-checkout-terms", "red", anchor,
      `‘${textOf(action) || attr(action,"value")}’ 버튼은 바로 보이지만, ${missing.join("과 ")}은 ‘${textOf(anchor)}’${evidence.depth > 1 ? "와 그 안쪽 안내까지 펼쳐야" : " 항목을 펼쳐야"} 확인할 수 있어요.`,
      "체험이나 결제를 시작하기 전에 해지가 언제 적용되는지, 남은 기간을 환불받을 수 있는지 버튼 가까이에 알려 주세요.", [...evidence.lines]);
  }
  return findings;
}
