import Link from "next/link";
import { Plus } from "lucide-react";
import { DashboardProjects } from "../../../components/entry/dashboard-projects";
import { loginHref } from "../../../lib/auth-return";
import { signedInAccountId } from "../../../server/auth";
import styles from "../../../components/project-repository.module.css";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const account = await signedInAccountId();
  return <main className={styles.main}>
    <header className={styles.header}>
      <div><h1>내 프로젝트</h1><p>작업을 이어서 열거나 새 프로젝트를 시작하세요.</p></div>
      <Link className={styles.primary} href="/start"><Plus size={18} aria-hidden="true" /> 새 프로젝트</Link>
    </header>
    {!account && <div className={styles.controls}>
      <p className={styles.guest}>로그인하면 계정에 저장한 작업을 다른 기기에서도 열 수 있어요.</p>
      <Link className={styles.account} href={loginHref("/projects")}>로그인</Link>
    </div>}
    <DashboardProjects key={account ?? "guest"} account={account} />
  </main>;
}
