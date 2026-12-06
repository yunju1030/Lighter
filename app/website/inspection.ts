import { parse, type DefaultTreeAdapterMap } from "parse5";

import { decide, ruleFor, rules, rulesVersion, type Severity } from "../inspection-rules.ts";

export type Element = DefaultTreeAdapterMap["element"];
type Node = DefaultTreeAdapterMap["node"];

export type Finding = {
  id: string;
  typeId: string;
  severity: Severity;
  ruleVersion: string;
  label: string;
  context: string;
  price: string;
  location: string;
  line: number;
  column: number;
  offset: number;
  reason: string;
  patch?: { start: number; end: number };
};

const htmlNamespace = "http://www.w3.org/1999/xhtml";
const pricePattern = /(?:[₩￦$€£¥]\s*\d[\d,.]*|[+＋]?\s*\d[\d,.]*\s*(?:원|KRW\b|USD\b|EUR\b|GBP\b|JPY\b)|[+＋]\s*\d[\d,.]+)(?![\d,.])/gi;
const addOn = ruleFor("3")!.clue;
const commerce = /상품|제품|주문|결제|구매|장바구니|합계|금액|가격|수량|checkout|payment|cart\b|order\b|product|buy\b|subtotal|total\b/i;
const summary = /주문\s*(?:요약|내역|확인|완료)|선택(?:한|된)\s*(?:옵션|상품|내역)|결제\s*(?:내역|완료)|구매\s*내역|order\s*(?:summary|details|confirmation)|review (?:your )?order|your selection|selected (?:items|options)/i;
const nonAddOn = /개인정보|이용약관|동의|소식|광고\s*수신|뉴스레터|로그인|newsletter|terms of|privacy|remember me|marketing/i;
const freeChoice = /무료|무상|(?<![\d,.])0\s*원|(?:선택|신청|가입|추가|포장|보증|보험)\s*(?:하지\s*않|안\s*함|없음)|no (?:thanks|protection|coverage)|without|free\b/i;
const serverTemplate = /<\?(?:php|=)|<%[=@#-]?|\{%\s*(?:extends|include|block|for|if)\b/i;

export function parseMarkup(source: string) {
  return parse(source.replace(/^\uFEFF/, " "), { sourceCodeLocationInfo: true, scriptingEnabled: false });
}

export function elements(node: Node): Element[] {
  const result: Element[] = [];
  const stack = [node];
  while (stack.length) {
    const item = stack.pop()!;
    if ("tagName" in item) result.push(item);
    if ("childNodes" in item) {
      for (let i = item.childNodes.length - 1; i >= 0; i--) stack.push(item.childNodes[i]);
    }
  }
  return result;
}

export function attr(element: Element, name: string) {
  return element.attrs.find((item) => item.name === name && !item.namespace)?.value;
}

export function htmlElement(element: Element) {
  return element.namespaceURI === htmlNamespace;
}

function normalize(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

export function textOf(node: Node, limit = 420) {
  const pieces: string[] = [];
  let length = 0;
  const stack = [node];
  while (stack.length && length < limit) {
    const item = stack.pop()!;
    if ("value" in item) {
      const text = item.value.slice(0, limit - length);
      pieces.push(text);
      length += text.length;
    } else if ("childNodes" in item && !("tagName" in item && (/^(script|style|template|noscript|option)$/i.test(item.tagName) || attr(item, "hidden") !== undefined || attr(item, "aria-hidden") === "true"))) {
      for (let i = item.childNodes.length - 1; i >= 0; i--) stack.push(item.childNodes[i]);
    }
  }
  return normalize(pieces.join(" "));
}

function parentsOf(element: Element) {
  const parents: Element[] = [];
  let current = element.parentNode;
  while (current && "tagName" in current) {
    parents.push(current);
    current = current.parentNode;
  }
  return parents;
}

export function displayed(element: Element) {
  return [element, ...parentsOf(element)].every((node) =>
    attr(node, "hidden") === undefined && attr(node, "aria-hidden") !== "true" &&
    !/^(template|noscript)$/.test(node.tagName) &&
    !/(?:display\s*:\s*none|visibility\s*:\s*hidden)(?:\s*[!;]|\s*$)/i.test(attr(node, "style") ?? ""),
  );
}

function displayedState(control: Element) {
  if (control.tagName === "input") {
    const type = (attr(control, "type") ?? "").toLowerCase();
    if (type === "checkbox" || type === "radio") return { type, selected: attr(control, "checked") !== undefined };
  }
  if (control.tagName === "option") {
    return { type: "option", selected: attr(control, "selected") !== undefined };
  }
  if (/^(checkbox|radio|switch|option)$/.test(attr(control, "role") ?? "")) {
    return { type: "custom", selected: attr(control, "aria-checked") === "true" || attr(control, "aria-selected") === "true" };
  }
}

function hasCharge(text: string) {
  return [...text.matchAll(pricePattern)].find(([price]) => /[1-9]/.test(price))?.[0].trim() ?? "";
}

export function inspectPage(source: string, document = parseMarkup(source)): { findings: Finding[]; limitation?: string } {
  const nodes = elements(document).filter(htmlElement);
  const body = nodes.find((node) => node.tagName === "body");
  const headings = nodes.filter((node) => /^(h[1-6]|title|legend)$/.test(node.tagName) && displayed(node)).map((node) => textOf(node, 100));
  const hasClientRoot = nodes.some((node) => /^(root|app|__next|__nuxt)$/i.test(attr(node, "id") ?? "") &&
    /^(?:(?:loading|please wait|로딩(?:\s*중)?|불러오는\s*중)[\s.!…]*)?$/i.test(textOf(node)));
  const hasExternalRefresh = nodes.some((node) => node.tagName === "meta" && attr(node, "http-equiv")?.toLowerCase() === "refresh" && /url\s*=/i.test(attr(node, "content") ?? ""));
  const bodyText = body ? textOf(body, 600) : "";
  const componentShell = nodes.some((node) => node.tagName === "script" && attr(node,"type") === "module") &&
    nodes.some((node) => node.tagName.includes("-")) && nodes.some((node) => node.tagName === "main" && !textOf(node));
  if (!body || hasExternalRefresh || serverTemplate.test(source) ||
      componentShell ||
      (nodes.some((node) => node.tagName === "script") && (!bodyText || hasClientRoot && !nodes.some((node) => /^(input|select|button|form)$/.test(node.tagName))))) {
    return { findings: [], limitation: "이 HTML은 화면을 그리는 스크립트, 서버 템플릿 또는 다른 페이지가 필요해요. 완성된 화면을 정적 HTML로 저장하거나 이미지 검사로 이동해 주세요." };
  }

  const ids = new Map<string, Element>();
  const labels = new Map<string, string[]>();
  for (const node of nodes) {
    const id = attr(node, "id");
    if (id && !ids.has(id)) ids.set(id, node);
    const target = node.tagName === "label" && attr(node, "for");
    if (target && displayed(node)) labels.set(target, [...(labels.get(target) ?? []), textOf(node, 150)]);
  }

  function controlLabel(node: Element) {
    if (node.tagName === "option") {
      return normalize(attr(node, "label") || node.childNodes.flatMap((child) => "value" in child ? [child.value] : []).join(" "));
    }
    const referenced = (attr(node, "aria-labelledby") ?? "").split(/\s+/).flatMap((key) => {
      const target = ids.get(key);
      return target ? [textOf(target, 140)] : [];
    }).join(" ");
    const wrapper = parentsOf(node).find((parent) => parent.tagName === "label");
    return referenced || attr(node, "aria-label") || labels.get(attr(node, "id") ?? "")?.join(" ") ||
      (wrapper && textOf(wrapper, 150)) || (attr(node, "role") ? textOf(node, 150) : "");
  }
  const disabledControl = (node: Element) => [node, ...parentsOf(node)].some((parent) =>
    attr(parent, "disabled") !== undefined || attr(parent, "aria-disabled") === "true");
  const isFreeAlternative = (node: Element) => {
    const label = controlLabel(node);
    return freeChoice.test(label) && !hasCharge(label) && displayed(node) && !disabledControl(node);
  };
  const defaultOptions = new Set<Element>();
  const hasFreeOption = new Set<Element>();
  for (const select of nodes.filter((node) => node.tagName === "select")) {
    const options = elements(select).filter((node) => node.tagName === "option");
    const explicit = options.filter((node) => attr(node, "selected") !== undefined);
    const multiple = attr(select, "multiple") !== undefined;
    const firstEnabled = () => options.find((node) => !disabledControl(node));
    const defaultOption = explicit.at(-1) ?? (Number(attr(select, "size") || 1) <= 1 ? firstEnabled() : undefined);
    for (const option of multiple ? explicit : defaultOption ? [defaultOption] : []) {
      defaultOptions.add(option);
    }
    if (!multiple && defaultOption && options.some((option) => option !== defaultOption && isFreeAlternative(option) &&
      !(attr(select, "required") !== undefined && attr(option, "value") === ""))) hasFreeOption.add(defaultOption);
  }
  type RadioGroup = { selected?: Element; hasFree: boolean };
  const radioGroups = new Map<Element | undefined, Map<string, RadioGroup>>();
  const groupOfRadio = new Map<Element, RadioGroup>();
  for (const radio of nodes.filter((node) => node.tagName === "input" && attr(node, "type")?.toLowerCase() === "radio")) {
    const name = attr(radio, "name");
    if (!name) continue;
    const form = attr(radio, "form");
    const owner = form === undefined ? parentsOf(radio).find((parent) => parent.tagName === "form") : ids.get(form);
    const key = owner?.tagName === "form" ? owner : undefined;
    const groups = radioGroups.get(key) ?? new Map<string, RadioGroup>();
    const group = groups.get(name) ?? { hasFree: false };
    if (attr(radio, "checked") !== undefined) group.selected = radio;
    if (isFreeAlternative(radio)) group.hasFree = true;
    groups.set(name, group);
    radioGroups.set(key, groups);
    groupOfRadio.set(radio, group);
  }

  const pageHeadings = headings.join(" ").slice(0, 1200);
  const mainHeading = nodes.find((item) => item.tagName === "h1" && displayed(item));
  const findings: Finding[] = [];
  for (const node of nodes) {
    const state = displayedState(node);
    const location = node.sourceCodeLocation;
    const selected = state?.type === "option" ? defaultOptions.has(node) : state?.selected;
    if (!state || !selected || !location?.startTag || !displayed(node)) continue;
    const radio = groupOfRadio.get(node);
    if (radio && radio.selected !== node) continue;

    const parents = parentsOf(node);
    const id = attr(node, "id");
    const wrapper = parents.find((parent) => parent.tagName === "label");
    const label = controlLabel(node);
    const description = (attr(node, "aria-describedby") ?? "").split(/\s+/).flatMap((key) => {
      const target = ids.get(key);
      return target ? [textOf(target, 150)] : [];
    }).join(" ");
    const namedOption = normalize(label + " " + description);
    if (freeChoice.test(namedOption) && !hasCharge(namedOption)) continue;
    const local = parents.filter((parent) => !/^(html|body|head|main|form|select)$/.test(parent.tagName)).slice(0, 3);
    const row = local.find((parent) => parent !== wrapper && textOf(parent, 210).length <= 180 &&
      elements(parent).filter((item) => displayedState(item)).length === 1 && hasCharge(textOf(parent, 210)));
    const nearby = row ? textOf(row, 210) : "";
    const evidence = normalize([namedOption, nearby].filter(Boolean).join(" "));
    const price = hasCharge(namedOption) || hasCharge(nearby);
    if (!evidence || !price || nonAddOn.test(label)) continue;

    const group = parents.find((parent) => /^(fieldset|section|article|form)$/.test(parent.tagName));
    const region = parents.find((parent) => /^(form|main|section|article)$/.test(parent.tagName));
    const context = region ? textOf(region, 360) : group ? textOf(group, 300) : nearby;
    const inCommerce = commerce.test([pageHeadings, context, bodyText].join(" "));
    const optionHint = addOn.test(evidence);
    if (!optionHint && !(inCommerce && /[+＋]/.test(evidence))) continue;

    // A read-only summary can be a sibling of the editable order form.
    const surroundingHeadings = parents.map((parent) => parent.childNodes.filter(
      (child): child is Element => "tagName" in child && /^(h[1-6]|legend)$/.test(child.tagName) &&
        (child.sourceCodeLocation?.startOffset ?? Infinity) < location.startOffset && displayed(child),
    ).at(-1)).flatMap((heading) => heading ? [textOf(heading, 100)] : []);
    const summaryState = summary.test([mainHeading && textOf(mainHeading, 100), ...surroundingHeadings].join(" "));
    const disabled = disabledControl(node);
    const checked = location.attrs?.checked;
    const checkedOnce = checked && !/\schecked(?=[\s=>/])/i.test(source.slice(checked.endOffset, location.startTag.endOffset));
    const select = state.type === "option" ? parents.find((parent) => parent.tagName === "select") : undefined;
    const owner = select ?? node;
    const bound = owner.attrs.some(({ name }) => /^(?:v-model|data-bind|x-model)(?:$|[.:])/i.test(name));
    const required = attr(owner, "required") !== undefined || attr(owner, "aria-required") === "true";
    const optionalDefault = state.type === "checkbox" ? checkedOnce && !required :
      optionHint && (radio && checkedOnce && radio.hasFree || hasFreeOption.has(node));
    const verified = optionalDefault && inCommerce && !summaryState && !disabled && !bound;
    const severity = decide("3", { observation: evidence, paid: Boolean(price), selected: true, verified: verified ? "initial-paid-selection" : undefined });
    if (!severity) continue;
    const canPatch = severity === "red" && state.type === "checkbox" && checked && label && addOn.test(label);
    const patch = canPatch ? { start: checked!.startOffset, end: checked!.endOffset } : undefined;
    const reason = summaryState || disabled ? "이 화면에는 선택한 옵션이 표시돼요. 앞 단계에서 직접 골랐는지 살펴보세요."
      : severity === "red" ? `직접 고르기 전부터 ${price.replace(/^[+＋]\s*/, "")}짜리 부가 옵션이 선택돼 있어요.`
      : "유료 옵션이 선택돼 있어요. 처음부터 선택돼 있었는지는 이 화면만으로 알기 어려워요.";
    const typeLabel = node.tagName === "input" ? 'input[type="' + state.type + '"]' : node.tagName;
    findings.push({
      id: "option-" + location.startOffset,
      typeId: "3", severity, ruleVersion: rulesVersion,
      label: label || nearby,
      context: context || nearby,
      price,
      location: id ? typeLabel + " #" + id : typeLabel,
      line: location.startLine,
      column: location.startCol,
      offset: location.startOffset,
      reason,
      patch,
    });
  }
  const bypass = /비회원\s*(?:구매|결제)|guest checkout/i.test(bodyText);
  const staticForm = !nodes.some(node => node.tagName === "script" || node.attrs.some(attribute => /^on/i.test(attribute.name)));
  for (const node of nodes) {
    const location = node.sourceCodeLocation?.startTag;
    if (!location || !displayed(node) || !/^(button|a|label|p|li|span|small|strong|summary|output|time|div|h[1-6])$/.test(node.tagName)) continue;
    if (node.tagName === "div" && node.childNodes.some((child) => "tagName" in child &&
      /^(?:div|p|section|article|ul|ol|form|button|a|input|label|select|h[1-6])$/.test(child.tagName))) continue;
    const label = textOf(node, 180);
    if (!label || label.length >= 180 || node.childNodes.some(child => "tagName" in child && textOf(child) === label)) continue;
    for (const rule of rules) {
      if (rule.id === "3") continue;
      const control = node.tagName === "label" ? ids.get(attr(node,"for") ?? "") ?? elements(node).find(child => child.tagName === "input") : undefined;
      const form = control && !attr(control,"form") ? parentsOf(control).find(parent => parent.tagName === "form") : undefined;
      // A required, enabled native checkbox blocks form validation until selected.
      const blocks = rule.id === "forced-enrollment" && staticForm && form && control &&
        /뉴스레터|마케팅|광고|newsletter|marketing/i.test(label) && attr(control,"type")?.toLowerCase() === "checkbox" &&
        attr(control,"required") !== undefined && attr(control,"checked") === undefined && displayed(control) &&
        ![control,...parentsOf(control)].some(parent => attr(parent,"disabled") !== undefined) &&
        attr(form,"novalidate") === undefined && !nodes.some(item => attr(item,"formnovalidate") !== undefined) &&
        elements(form).some(item => /^(button|input)$/.test(item.tagName) && (attr(item,"type") ?? (item.tagName === "button" ? "submit":"")).toLowerCase() === "submit" && attr(item,"disabled") === undefined && displayed(item));
      const severity = decide(rule.id, { observation: label,
        verified: blocks ? "required-enrollment" : undefined,
        excluded: rule.id === "forced-enrollment" && (bypass || !commerce.test(bodyText)) });
      if (!severity) continue;
      findings.push({ id: rule.id + "-" + location.startOffset, typeId: rule.id, severity, ruleVersion: rulesVersion,
        label, context: "", price: "", location: node.tagName, offset: location.startOffset,
        line: location.startLine, column: location.startCol,
        reason: blocks ? "이 결제 양식에서 광고 가입 체크박스를 선택하지 않으면 브라우저의 필수 입력 검사를 통과할 수 없어요." : rule.id === "10" ? "이 화면은 해지를 요청할 수 있는 방법을 제한하고 있어요." : rule.question });
    }
  }
  return { findings };
}

export function applyPatches(source: string, findings: Finding[], selected: string[]) {
  const ids = new Set(selected);
  const edits = findings.flatMap(({ id, patch }) => ids.has(id) && patch ? [patch] : []);
  return edits.sort((a, b) => b.start - a.start).reduce(
    (html, { start, end }) => html.slice(0, start) + html.slice(end), source,
  );
}
