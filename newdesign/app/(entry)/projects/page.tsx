import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { FlightLink } from "../../intro/flight-link";
import { Plus } from "lucide-react";
import { DashboardProjects } from "../../../components/entry/dashboard-projects";
import { loginHref } from "../../../lib/auth-return";
import { signedInAccountId } from "../../../server/auth";
import guide from "../../../components/archive/guide.module.css";
import styles from "../../../components/project-repository.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "나의 저장소 · Lighter" };

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const [account, query] = await Promise.all([signedInAccountId(), searchParams]);
  if (!account && query.guest !== "1") redirect(loginHref("/projects"));
  return <main className={styles.main} data-flight-content="projects">
    <header className={styles.header}>
      <div className={styles.introduction}>
        <span className={guide.dock} data-flight-dock="projects" data-flight-look="right" aria-hidden="true" />
        <div>
          <h1>{account ? "나의 저장소" : "게스트 저장소"}</h1>
          <p>작업을 이어서 열거나 새 프로젝트를 시작하세요.</p>
        </div>
      </div>
      <FlightLink className={styles.primary} href="/start" prefetch><Plus size={18} aria-hidden="true" /> 새 프로젝트</FlightLink>
    </header>
    {!account && <div className={styles.controls}>
      <p className={styles.guest}>로그인하면 계정에 저장한 작업을 다른 기기에서도 열 수 있어요.</p>
      <Link className={styles.account} href={loginHref("/projects")}>로그인</Link>
    </div>}
    <DashboardProjects key={account ?? "guest"} account={account} />
  </main>;
}
