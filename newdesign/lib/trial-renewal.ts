import { attr, displayed, elements, textOf, type Element } from "../../app/website/inspection";
import type { ScreenId } from "./domain";
import type { PersonalFinding } from "./personal-inspection";
import { personalCriteriaVersion, personalType } from "./personal-criteria";

const historyTitle = /결제\s*내역|청구\s*내역|거래\s*(?:내역|기록)|결제\s*기록|이용\s*내역|billing history|payment history/i;
const trial = /무료\s*(?:체험|이용)\s*(?:시작|등록)|free trial (?:started|activated|start)/i;
const paid = /정기\s*(?:결제|청구)|구독료\s*결제|recurring (?:charge|payment)|subscription renewal/i;
const datePattern = /(?<![0-9])(?:(20[0-9]{2})[.년/-]\s*([0-9]{1,2})[.월/-]\s*([0-9]{1,2})(?:일)?|([0-9]{1,2})월\s*([0-9]{1,2})일)(?![0-9])/;
const amountPattern = /(?:[₩￦$]\s*[\d,]+(?:\.\d+)?|[\d,]+(?:\.\d+)?\s*(?:원|KRW\b|USD\b))/i;
const unsettled = /다음\s*(?:정기\s*)?(?:결제|청구)|예정|승인\s*대기|보류|미결제|실패|승인\s*거절|취소|환불|declined|refund|revers(?:al|ed)|scheduled|upcoming|pending|voided|cancell?ed/i;
const renewalContext = /유료\s*전환|자동\s*(?:갱신|결제)|체험.{0,16}(?:종료|유료)|paid renewal|trial conversion|auto[- ]renewal/i;
const recordedNotice = /(?:사전\s*)?(?:고지|알림|안내|통지|메일|이메일|문자).{0,22}(?:발송|전달|수신|열람|고지|안내)\s*(?:완료|됨|했|되었)|(?:사전\s*)?(?:고지|통지|안내)\s*완료|(?:notice|notification|email)\s+(?:delivered|sent|received)/i;
const recordedConsent = /(?:동의|승인)\s*(?:완료|했|함|하셨|받았)|consent\s+(?:given|recorded)|accepted\s+(?:the\s+)?renewal/i;
const negativeRecord = /(?:발송|동의|수신)\s*예정|실패|철회|거부|미\s*(?:동의|수신|발송)|동의하지|보내지|발송하지|받지\s*않|not (?:sent|delivered|given)|withdrawn|declined/i;

function parent(el: Element) {
  return el.parentNode && "tagName" in el.parentNode ? el.parentNode : undefined;
}

type ReceiptDate = { value: number; label: string; month: number; datedYear: boolean };

function comparableDates(a: ReceiptDate, b: ReceiptDate) {
  return a.datedYear === b.datedYear && (a.datedYear || a.month === b.month);
}

function dateValue(text: string): ReceiptDate | undefined {
  const m = datePattern.exec(text);
  if (!m) return;
  const month = Number(m[2] ?? m[4]), d = Number(m[3] ?? m[5]);
  // Use a leap year to validate month/day labels; compare these only within the same month.
  const y = m[1] ? Number(m[1]) : 2000;
  const utc = new Date(Date.UTC(y, month - 1, d));
  if (utc.getUTCMonth() === month - 1 && utc.getUTCDate() === d) return { value: +utc, label: m[0], month, datedYear: Boolean(m[1]) };
}

function amountValue(text: string) {
  const amount = amountPattern.exec(text)?.[0];
  if (amount) return { label: amount, value: Number(amount.replace(/[^\d.]/g, "")) };
}

function productLabel(text: string, activity?: RegExp) {
  const label = (activity ? text.replace(activity, " ") : text).replace(/결제\s*완료|청구\s*완료|승인\s*완료|완료|paid|complete[d]?/gi, " ");
  return label.toLowerCase().replace(/[\s:·|‐–—()-]/g, "");
}

function receiptRow(label: Element, boundary: Element, free: boolean) {
  const activity = free ? trial : paid;
  let container: Element | undefined;
  for (let row: Element | undefined = label; row && row !== boundary; row = parent(row)) {
    if (/^(?:ul|ol|table|section)$/.test(row.tagName)) break;
    const text = textOf(row, 2200);
    // Stop before another transaction. Its date, amount or status belongs to a different row.
    if ((free ? paid : trial).test(text) || [...text.matchAll(new RegExp(datePattern, "g"))].length > 1) break;
    if (dateValue(text) && amountValue(text)) container = row;
    if (row.tagName === "li" || row.tagName === "tr" || row.tagName === "article" || attr(row, "role") === "row") break;
  }
  if (!container || unsettled.test(textOf(container)) || unsettled.test(attr(container, "data-status") ?? "")) return;
  const parts = elements(container).filter(el => displayed(el) && el.sourceCodeLocation && !el.childNodes.some(n => "tagName" in n));
  const datePart = parts.find(el => dateValue(textOf(el)));
  const pricePart = parts.find(el => amountValue(textOf(el)));
  if (!datePart || !pricePart) return;
  const date = dateValue(textOf(datePart))!;
  const amount = amountValue(textOf(pricePart))!;
  if (free ? amount.value !== 0 : amount.value <= 0) return;
  return { date, amount, product: productLabel(textOf(label), activity), row: container,
    evidence: [{ node: label, text: textOf(label, 180) }, { node: pricePart, text: amount.label }, { node: datePart, text: date.label }] };
}

function ledger(row: Element, section: Element) {
  for (let node = parent(row); node && node !== section; node = parent(node)) {
    if (/^(?:ul|ol|table|section)$/.test(node.tagName)) return node;
  }
  return section;
}

function identifiers(row: Element) {
  const nodes = elements(row);
  return ["data-subscription-id", "data-plan-id", "data-product-id"].map(key => nodes.map(n => attr(n, key)).find(Boolean));
}

function reversedInHistory(nodes: Element[], charge: NonNullable<ReturnType<typeof receiptRow>>) {
  const chargeId = attr(charge.row, "data-transaction-id");
  return nodes.some(n => {
    if (!/^(?:li|tr|p|div)$/.test(n.tagName) || !displayed(n) ||
      n.childNodes.some(child => "tagName" in child && /^(?:li|tr|ul|ol|table|div|p)$/.test(child.tagName))) return false;
    const text = textOf(n);
    if (!/(?:전액\s*환불|환불|승인\s*취소|결제\s*취소)\s*(?:완료|처리됨|되었|됨)|refunded|reversed/i.test(text)) return false;
    if (chargeId && attr(n, "data-reverses") === chargeId) return true;
    const date = dateValue(text);
    return Boolean(charge.product && productLabel(text).includes(charge.product) &&
      date && comparableDates(date, charge.date) && date.value >= charge.date.value && amountValue(text)?.value === charge.amount.value);
  });
}

function recordedBeforeCharge(nodes: Element[], paidDate: ReceiptDate, product: string, amount: number) {
  const recorded = { notice: false, consent: false };
  for (const node of nodes) {
    if (!displayed(node) || !/^(?:p|li|tr|div|span|dd|dt)$/.test(node.tagName)) continue;
    if (node.childNodes.some(n => "tagName" in n && /^(?:p|li|tr|div|dl|ul|ol|section|article)$/.test(n.tagName))) continue;
    const text = textOf(node);
    if (!renewalContext.test(text) || negativeRecord.test(text)) continue;
    const date = dateValue(text);
    if (date ? !comparableDates(date, paidDate) || date.value >= paidDate.value : !/사전|결제\s*전|전환\s*전|before (?:charging|renewal)/i.test(text)) continue;
    // A different price or product in a notification must not clear this subscription.
    const reportedAmount = amountValue(text);
    if (reportedAmount && reportedAmount.value !== amount) continue;
    const namedProduct = /(?:상품명|이용권명|구독명|product|plan)\s*[:：]\s*([^|·;,]+)/i.exec(text)?.[1];
    if (namedProduct && product && !productLabel(namedProduct).includes(product)) continue;
    recorded.notice ||= recordedNotice.test(text);
    recorded.consent ||= recordedConsent.test(text);
  }
  return recorded;
}

// A receipt establishes a charge, but cannot establish that a prior notification was missing.
export function trialRenewalFinding({ source, screen, file }: { source: string; screen: ScreenId; file: string }, nodes: Element[]): PersonalFinding | undefined {
  if (!historyTitle.test(source) || !trial.test(source) || !paid.test(source)) return;
  for (const heading of nodes.filter(el => /^(?:h[1-6]|caption)$/.test(el.tagName) && displayed(el) && historyTitle.test(textOf(el)))) {
    let section = parent(heading);
    while (section && !["section", "article", "table", "main", "body"].includes(section.tagName)) section = parent(section);
    if (!section) continue;
    const history = elements(section);
    const rows = history.filter(el => el.sourceCodeLocation && displayed(el) && !el.childNodes.some(child => "tagName" in child));
    const starts = rows.filter(el => trial.test(textOf(el)));
    const charges = rows.filter(el => paid.test(textOf(el)));
    if (starts.length !== 1) continue;
    const first = receiptRow(starts[0], section, true);
    if (!first) continue;
    const freeIds = identifiers(first.row);
    const matches = charges.flatMap(label => {
      const charge = receiptRow(label, section, false);
      if (!charge || !comparableDates(first.date, charge.date) || charge.date.value <= first.date.value ||
        ledger(first.row, section) !== ledger(charge.row, section)) return [];
      const ids = identifiers(charge.row);
      if ((first.product && charge.product && first.product !== charge.product) ||
        ids.some((id, i) => id && freeIds[i] && id !== freeIds[i])) return [];
      if (charges.length > 1 && !(first.product && first.product === charge.product) &&
        !ids.some((id, i) => id && id === freeIds[i])) return [];
      return [{ label, charge }];
    }).sort((a, b) => a.charge.date.value - b.charge.date.value);
    if (!matches.length || matches[0].charge.date.value === matches[1]?.charge.date.value) continue;
    const { label, charge: next } = matches[0];
    if (reversedInHistory(history, next)) continue;
    const proof = recordedBeforeCharge(nodes, next.date, next.product || first.product, next.amount.value);
    if (proof.notice && proof.consent) continue;
    const missing = proof.notice ? "동의 기록" : proof.consent ? "전환 안내 기록" : "전환 안내와 동의 기록";
    const type = personalType("renewal")!;
    const offset = label.sourceCodeLocation!.startOffset;
    const fact = `결제 내역에 ${first.date.label} 무료 체험 ${first.amount.label}과 ${next.date.label} 정기결제 ${next.amount.label}이 차례로 표시돼요.`;
    return { id: screen + ":renewal:" + offset, title: type.name, screen, file, offset, severity: "yellow", fact,
      check: `첫 유료 결제 전의 ${missing}을 확인해 주세요.`,
      audit: { typeId: type.id, criterionVersion: personalCriteriaVersion, contributions: ["static"],
        rationale: `무료 체험 뒤에 정기결제된 내역이 있어요. 이 화면에서는 첫 결제 전의 ${missing}을 확인하기 어려워요.`,
        evidence: [...next.evidence, ...first.evidence].map(({ node, text }) => ({ file, line: node.sourceCodeLocation!.startLine, text })),
        comparedCaseIds: [], citedCaseIds: [], ruleIds: ["official:" + type.officialId, "personal:trial-to-paid-history"] } };
  }
}
