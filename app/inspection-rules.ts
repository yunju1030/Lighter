export const rulesVersion = "2026-12-06.2";
export type Severity = "red" | "yellow";

const guide = "온라인 다크패턴 자율관리 가이드라인";
const guideUrl = "https://kodaa.or.kr/post_file_download.cm?c=YTo1OntzOjEwOiJib2FyZF9jb2RlIjtzOjIyOiJiMjAxODA4MjM1YjdlNGRkYWJmM2M2IjtzOjk6InBvc3RfY29kZSI7czoyMjoicDIwMjMwODA3MzcwMGI2ZWY3NDIxNiI7czo5OiJmaWxlX2NvZGUiO3M6MjI6InAyMDIzMDgwNzgyMmE2OGYwMDJlNTUiO3M6MTk6InBvc3RfZG93bmxvYWRfdG9rZW4iO3M6MTM6IjY5ZTEwNmEzMGE3YWEiO3M6MTE6Im1lbWJlcl9jb2RlIjtOO30%3D";
const mathur = "Dark Patterns at Scale: Findings from a Crawl of 11K Shopping Websites";

export const rules = [
  { id: "10", title: "취소·탈퇴 등의 방해", classification: "공정거래위원회", document: guide, locator: "19쪽", url: guideUrl,
    red: "검증된 취소 경로에 불필요한 차단이 있고 가입 경로와 비교할 수 있음", yellow: "취소에 전화·상담·별도 경로가 필요하다는 안내",
    exclude: "분명한 직접 취소 경로 또는 합리적인 보안 확인", normal: "계정 설정에서 직접 해지 및 결과 확인",
    clue: /(?=.*(?:취소|해지|탈퇴|cancel|unsubscribe))(?=.*(?:전화|상담|통화|방문|불가|불가능|할 수 없|되지 않|지원하지 않|call|contact|only))/i,
    question: "가입과 해지의 실제 경로를 비교했나요? 온라인에서 직접 해지할 수 있나요?" },
  { id: "3", title: "특정옵션의 사전선택", classification: "공정거래위원회", document: guide, locator: "19쪽", url: guideUrl,
    red: "같은 유료 옵션의 비용·선택 컨트롤·첫 진입 기본값이 확인됨", yellow: "같은 유료 옵션의 비용과 선택 상태가 보이지만 초기값이나 이전 조작이 미확인",
    exclude: "무료 배지, 미선택 옵션, 고객이 직접 선택한 것으로 확인된 주문 요약", normal: "유료 포장이 미선택 상태로 시작",
    clue: /추가|옵션|유료|포장|부가|보증|보험|기프트|각인|배송|팁|기부|구독|add[ -]?on|extra|optional|gift|wrap|warranty|insurance|protection|shipping|donat|tip\b|upgrade|subscription/i,
    question: "고객이 직접 선택하기 전에도 체크돼 있었나요?" },
  { id: "forced-enrollment", title: "강제 등록·가입", classification: "Mathur 외, 2019", document: mathur, locator: "표 1", url: "https://arxiv.org/abs/1907.07032",
    red: "주요 작업과 무관한 가입 없이는 진행할 수 없음을 실제로 검증", yellow: "구매 등 주요 작업에서 계정·구독 가입을 필수라고 표시",
    exclude: "비회원 진행이 확인되거나 작업 자체가 계정 관리임", normal: "비회원 구매와 선택적인 회원 가입",
    clue: /(?=.*(?:가입|등록|구독|account|sign up|subscribe))(?=.*(?:필수|해야|필요|이후에만|required|must|only))/i,
    question: "가입이나 구독을 거절해도 주 작업을 끝낼 수 있나요?" },
  { id: "2", title: "순차공개 가격책정", classification: "공정거래위원회", document: guide, locator: "5쪽", url: guideUrl,
    red: "같은 상품의 처음 가격과 이후 가격의 차이가 처음부터 산정 가능한 피할 수 없는 비용임을 검증", yellow: "산정 가능한 필수 비용이 처음 가격 밖에서 추가된다는 구체적 표시",
    exclude: "초기 표시 가격에 이미 포함됐거나 고객이 추가한 선택상품", normal: "첫 화면에 필수 비용을 포함한 총액 표시",
    clue: /(?=.*(?:수수료|비용|요금|fee|charge))(?=.*(?:필수|별도|미포함|추가|excluded|additional|mandatory))/i,
    question: "첫 가격에 포함됐나요? 같은 상품의 이 비용을 피할 수 있나요?" },
  { id: "out-of-context", title: "맥락에서 벗어나기", classification: "연구 기반 보조 유형 · Gray 외, 2024", document: "An Ontology of Dark Patterns Knowledge", locator: "온톨로지 참조표 2쪽 · Information without Context", url: "https://ontology.darkpatternsresearchandimpact.com/wp-content/uploads/2024/05/2024_Grayetal_CHI_OntologyReferenceSheet.pdf#page=2",
    red: "실제 이동 경로에서 관련 없는 위치에만 정보나 제어가 있고 원래 작업에서 찾을 수 없음을 검증", yellow: "진행 중인 작업과 명확히 관련 없는 위치로 안내하는 구체적 문구",
    exclude: "관련 있는 위치 또는 예측 가능한 이동과 복귀", normal: "구독 설정에서 해지 조건과 제어를 함께 제공",
    clue: /(?=.*(?:설정|메뉴|페이지|이동|settings|page))(?=.*(?:해지|권한|개인정보|동의|취소|cancel|privacy|consent))/i,
    question: "실제 링크의 목적지는 어디인가요? 원래 작업에서 제어를 찾을 수 있나요?" },
  { id: "time-limit", title: "시간제한 알림", classification: "공정거래위원회 · 압박형", document: guide, locator: "2쪽 유형표", url: guideUrl,
    red: "동일한 제안에서 기한이 재시작되거나 만료 후에도 같은 조건으로 계속 진행됨을 검증", yellow: "구체적인 카운트다운이나 구매 마감 표시가 있으나 실제 만료 동작 미확인",
    exclude: "유효한 고정 마감과 만료 후 조건 종료가 확인됨", normal: "모든 세션에 같은 종료 시각을 안내하고 그 시각에 제안 종료",
    clue: /\d{1,2}:\d{2}|(?:\d+\s*(?:초|분|시간)|오늘|곧)\s*(?:남|후|내|마감|종료|까지)|마감까지|남은 시간|ends in|time left/i,
    question: "새 세션에도 같은 마감 시각인가요? 만료 후 실제로 같은 조건이 종료되나요?" },
] as const;

export const ruleFor = (id: string) => rules.find(rule => rule.id === id);
const impacts: Record<string,string> = {
  "10": "취소에 드는 수고가 늘어나 사용자가 포기할 수 있어요.",
  "3": "의도하지 않은 부가 비용을 낼 수 있어요.",
  "forced-enrollment": "원하지 않는 가입을 받아들이거나 구매를 포기할 수 있어요.",
  "2": "처음 본 가격으로 결제할 수 있다고 예상할 수 있어요.",
  "out-of-context": "작업에 필요한 설정이나 조건을 찾기 어려울 수 있어요.",
  "time-limit": "조건을 충분히 비교하기 전에 결정할 수 있어요.",
};
export const ruleImpact = (id: string) => impacts[id];

type Evidence = {
  observation: string;
  excluded?: boolean;
  paid?: boolean;
  selected?: boolean;
  /** Only deterministic adapters can supply verified facts. */
  verified?: "initial-paid-selection" | "required-enrollment";
};

export function decide(ruleId: string, evidence: Evidence): Severity | undefined {
  const rule = ruleFor(ruleId);
  if (!rule || evidence.excluded || !evidence.observation.trim()) return;
  if (ruleId === "3") {
    if (!evidence.paid || !evidence.selected) return;
    return evidence.verified === "initial-paid-selection" ? "red" : "yellow";
  }
  const text = evidence.observation.replace(/\s+/g, " ");
  if (!rule.clue.test(text) && !(ruleId === "forced-enrollment" && evidence.verified === "required-enrollment")) return;
  if (ruleId === "10") {
    const supportOnly = /(?:해지|취소|탈퇴)(?:에 관한|\s*관련)?\s*(?:문의|안내|상담)(?:는|은|만|의|용)/.test(text);
    const notRequired = /(?:전화|상담|방문|통화).{0,18}(?:필요.{0,4}없|필요하지 않|없이|안 해도)/.test(text);
    const requiresContact = !supportOnly && !notRequired &&
      /(?:전화|통화|상담(?:원|센터)?|고객센터|방문)(?:로|으로|에서|을 통해|를 통해|으로 연락해|하여|해서)?\s*만|(?:전화|상담|통화|방문).{0,12}(?:해야|거쳐야|필수|[이가] 필요)|(?:must|only|have to)\s+(?:call|contact|visit)|(?:only|exclusively)\s+(?:by phone|in person)/i.test(text);
    const onlineBlocked = /(?:온라인|앱|웹|인터넷).{0,18}(?:해지|취소|탈퇴).{0,9}(?:불가|불가능|할 수 없|되지 않|지원하지 않)|(?:해지|취소|탈퇴).{0,14}(?:온라인|앱|웹)에서(?:는)?\s*(?:불가|불가능|할 수 없)/i.test(text);
    if (!requiresContact && !onlineBlocked) return;
  }
  if (ruleId === "2") {
    if (/선택\s*(?:가능|사항)|선택형|optional/i.test(text)) return;
    const included = /(?:가격|총액|금액|요금|합계)(?:에|에는|은|은 이미).{0,50}(?:포함|반영)|(?:수수료|비용|요금).{0,24}(?:포함돼|포함되|포함한|포함됨)|\bfees? (?:are )?included\b/i.test(text);
    if (included && !/미포함|불포함|포함.{0,5}(?:않|안 됨)|별도|제외|추가로|excluded/i.test(text)) return;
  }
  if (ruleId === "forced-enrollment" && /비회원\s*(?:구매|결제)|guest checkout/i.test(text)) return;
  if (ruleId === "out-of-context" && !/보안\s*설정|배송\s*설정|security settings|shipping settings|관련 없는|unrelated/i.test(text)) return;
  if (ruleId === "time-limit" && !/마감|종료|남은|남았|할인|특가|제안|ends|remaining|left/i.test(text)) return;
  return ruleId === "forced-enrollment" && evidence.verified === "required-enrollment" ? "red" : "yellow";
}
