import patterns from "./library-patterns.json";

export const libraryFolders = [
  { slug: "deceptive", name: "편취형", description: "소비자가 알아채기 어려운 인터페이스의 조작 등을 통해 비합리적이거나 예상치 못한 지출을 유도하는 유형" },
  { slug: "misleading", name: "오도형", description: "거짓을 알리거나 통상적인 기대와 전혀 다르게 화면, 문장 등을 구성해 소비자의 착각이나 실수를 유도하는 유형" },
  { slug: "obstruction", name: "방해형", description: "의사결정에 필요한 정보 수집, 분석 과정에 과도한 시간과 노력 혹은 비용이 들도록 설계하여 소비자가 합리적인 선택을 포기하도록 유도하는 유형" },
  { slug: "pressure", name: "압박형", description: "소비자에게 심리적인 압박을 가해 특정 행위를 하거나 하지 않도록 유도하는 유형" },
];

// Scanner findings and saved review URLs use the numeric criteria IDs.
const scannerIds: Record<string, string> = {
  renewal: "1",
  drip: "2",
  preselect: "3",
  hierarchy: "4",
  discount: "5",
  reviews: "6",
  bait: "7",
  ad: "8",
  trick: "9",
  cancel: "10",
  hidden: "11",
  compare: "12",
  repeat: "13",
};

export const libraryPatterns = patterns.map((pattern) => ({ ...pattern, routeId: scannerIds[pattern.id] }));
export type LibraryPattern = (typeof libraryPatterns)[number];

export const librarySources = {
  "가이드라인": { title: "공정거래위원회 다크패턴 방지를 위한 온라인 인터페이스 운영 가이드라인", url: "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156784349" },
  "사례집": { title: "디지털서비스 이용자 보호를 위한 다크패턴 사례집", url: "https://www.kmcc.go.kr/user.do?boardId=1025&boardSeq=65190&cp=1&dc=K02050200&mode=view&nop=10&page=A02050200" },
  "제재 자료": { title: "공정거래위원회 4개 통신판매사업자의 전자상거래법 위반 행위 제재 (2025. 10. 16. 조간)", url: "https://eiec.kdi.re.kr/policy/materialView.do?num=272195" },
  "BKL 해설": { title: "공정거래위원회의 다크패턴 의심사례 시정 (2025. 10. 30.)", url: "https://www.bkl.co.kr/law/insight/newsletter/6277" },
};
