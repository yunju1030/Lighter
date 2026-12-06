import type { Metadata } from "next";
import { connection } from "next/server";
import { auth, authConfigured, validAccountId } from "../server/auth";
import { Intro } from "./intro/intro";

export const metadata: Metadata = {
  title: "Lighter — 선택을 비추다",
  description: "웹 프로젝트를 가져와 화면과 동선을 검토하세요.",
};

export default async function Home() {
  await connection();
  const user = authConfigured() ? (await auth())?.user : undefined;
  const displayName = (user?.name?.trim() || user?.email || "").split("@")[0];
  const greeting = validAccountId(user?.id)
    ? displayName ? `반가워요, ${displayName}님!` : "다시 만나 반가워요!"
    : "안녕하세요! 한 번 살펴볼까요?";
  return <Intro greetingText={greeting} signedIn={validAccountId(user?.id)} />;
}
