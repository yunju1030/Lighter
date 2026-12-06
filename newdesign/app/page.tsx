import type { Metadata } from "next";
import { Intro } from "./intro/intro";

export const metadata: Metadata = {
  title: "Lighter — 선택을 비추다",
  description: "웹 프로젝트를 가져와 화면과 동선을 검토하세요.",
};

export default function Home() {
  return <Intro />;
}
