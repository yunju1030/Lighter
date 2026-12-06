import type { Metadata } from "next";
import { AboutExperience } from "../../../components/archive/about-experience";

export const metadata: Metadata = {
  title: "서비스 소개 · Lighter",
  description: "28,000원 머그컵의 결제 금액을 확인하고, Lighter로 다크패턴을 발견하고 수정하는 과정을 체험하세요.",
};

export default function AboutPage() {
  return <AboutExperience />;
}
