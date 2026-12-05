const signals: [string, RegExp][] = [
  ["initial-state", /checked|미리|기본|처음부터|자동.{0,16}선택|preselect|default/i],
  ["selection", /체크|선택|골라|고르|담으|토글|checked|select|choose/i],
  ["additional-cost", /더 비싸|가격이 더 높|유료|비용|별도|수수료|추가 금액|원\b|paid|fee|charge|surcharge/i],
  ["optional", /부가|추가 기능|옵션|선택 사항|단품|묶음|optional|add.on|upgrade/i],
  ["can-decline", /미선택|선택하지 않|건너뛰|선택 해제|나중에|skip|opt.out|decline|unchecked/i],
  ["blocked", /필수|해야만|못하|할 수 없|제한|막히|강제|required|cannot|block/i],
  ["late-disclosure", /뒤늦|결제.{0,12}(?:때|직전|마지막)|마지막.{0,16}(?:공개|비용)|나중에.{0,16}(?:공개|표시)|late.{0,8}disclos|at checkout/i],
  ["early-disclosure", /첫.{0,10}(?:화면|목록)|처음부터.{0,12}(?:고지|포함|표시)|총액에 포함|upfront|first shown/i],
  ["refund-cancellation", /해지|취소|탈퇴|철회|cancel|unsubscribe/i],
  ["entry", /가입|신청|체험|sign.up|enrol|trial/i],
  ["extra-step", /설문|사유|단계|추가 화면|전화|질문|survey|reason|step|call/i],
  ["repetition", /반복|다시|재요구|재노출|repeat|again/i],
  ["timer", /타이머|카운트다운|마감|종료까지|countdown|timer/i],
  ["discount", /특가|할인|할인가|sale|discount/i],
];

type Example = { id: string; type: string; summary: string; color: string };
const facets = (text: string) => new Set(signals.filter(([, match]) => match.test(text)).map(([name]) => name));
function grams(text: string) {
  const value = text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return new Set(Array.from({ length: Math.max(0, value.length - 2) }, (_, i) => value.slice(i, i + 3)));
}

export function rankCases<T extends Example>(examples: T[], query: string, hints: string[] = [], excluded: ReadonlySet<string> = new Set()) {
  const behavior = facets(query);
  const terms = grams(query);
  const ranked = examples.filter(({ id }) => !excluded.has(id)).map((item) => {
    const features = facets(item.summary);
    const common = [...features].filter((feature) => behavior.has(feature));
    const words = grams(item.summary);
    const lexical = [...words].filter((word) => terms.has(word)).length / Math.max(1, words.size);
    const score = common.length * 3 + lexical * 4 + (hints.includes(item.type) ? 2 : 0);
    return { ...item, common, score };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const examplesByBehavior = ranked.filter(({ color, score }) => color !== "X" && score > 0);
  const selected: typeof ranked = [];
  for (const item of examplesByBehavior) {
    if (selected.filter(({ type }) => type === item.type).length >= 3) continue;
    selected.push(item);
    if (selected.length === 8) break;
  }
  const types = new Set(selected.map(({ type }) => type));
  const contrasts = ranked.filter(({ color, type, score }) => color === "X" && (types.has(type) || score > 0))
    .sort((a, b) => Number(types.has(b.type)) - Number(types.has(a.type)) || b.score - a.score).slice(0, 2);
  return [...selected.map((item) => ({ ...item, role: "comparison" as const })),
    ...contrasts.map((item) => ({ ...item, role: "contrast" as const }))];
}
