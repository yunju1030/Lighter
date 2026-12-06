import type { Metadata } from "next";
import { libraryPatterns } from "../../../../app/library-content";
import { AboutExperience, type AboutExample } from "../../../components/archive/about-experience";

export const metadata: Metadata = {
  title: "서비스 소개 · Lighter",
  description: "머그컵 결제부터 예약 취소까지, 네 가지 다크패턴을 살펴보고 같은 화면의 수정 전후를 비교해 보세요.",
};

const questions = [
  { id: "preselect", lines: ["이 유료 옵션은", "누가 선택했을까요?"], prompt: "28,000원짜리 머그컵 한 개를 주문해 보세요.", notes: null },
  { id: "drip", lines: ["처음 본 가격은", "왜 달라졌을까요?"], prompt: "하룻밤 110,000원인 객실을 골랐어요. 실제로 얼마를 내게 될까요?", notes: { bad: "검색 결과에서 보이지 않던 세금과 리조트피가 결제 도중 하나씩 붙어요.", good: "첫 화면에서 필수 비용을 모두 합친 132,000원을 확인할 수 있어요." } },
  { id: "cancel", lines: ["예약은 한 번에,", "취소는 왜 전화로?"], prompt: "온라인으로 빌린 차예요. 같은 화면에서 예약을 취소할 수 있을까요?", notes: { bad: "예약은 온라인으로 받는데, 취소하려면 평일에 고객센터로 전화해야 해요.", good: "예약했던 화면에서 바로 취소를 신청할 수 있어요." } },
  { id: "repeat", lines: ["이미 거절했는데", "왜 또 물어볼까요?"], prompt: "멤버십 인상을 거절한 뒤 다시 방문했어요. 내 선택은 기억됐을까요?", notes: { bad: "지난번에 거절했던 멤버십 인상 안내가 다음 방문 때 또 나타나요.", good: "이전 선택을 기억해 곧바로 상품을 둘러볼 수 있어요." } },
] as const;

export default function AboutPage() {
  const examples: AboutExample[] = questions.map(({ id, lines, prompt, notes }) => {
    const pattern = libraryPatterns.find(item => item.id === id);
    if (!pattern) throw new Error(`Missing About example: ${id}`);
    const { routeId, group, name, assets: { bad, good } } = pattern;
    return { id, lines, prompt, notes, routeId, group, name, assets: { bad, good } };
  });
  return <AboutExperience examples={examples} />;
}
