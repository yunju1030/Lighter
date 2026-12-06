import { UserRound, UsersRound } from "lucide-react";
import { EntryCard } from "../../../components/entry/entry-layout";
import { DashboardProjects } from "../../../components/entry/dashboard-projects";
import { signedInAccountId } from "../../../server/auth";
import styles from "../../../components/entry/entry.module.css";
import dashboard from "./dashboard.module.css";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  const account = await signedInAccountId();
  const choices = <>
    <EntryCard href={account ? "/personal" : "/auth?mode=personal"} icon={<UserRound size={23} aria-hidden="true" />}
      title="개인으로 시작" description="내 프로젝트를 가져와 검토해요." />
    <EntryCard href={account ? "/teams" : "/auth?mode=team"} icon={<UsersRound size={23} aria-hidden="true" />}
      title="팀으로 시작" description="팀을 만들거나 진행 중인 검토에 참여해요." />
  </>;

  if (account) return <main className={dashboard.page}>
    <section className={dashboard.hero} aria-labelledby="start-title">
      <div className={dashboard.content}>
        <p className={dashboard.location}>마이페이지</p>
        <h1 id="start-title">어떻게 시작할까요?</h1>
        <div className={dashboard.actions}>{choices}</div>
      </div>
      <div className={dashboard.stage} aria-hidden="true">
        <div className={dashboard.robot} data-entry-robot="blue" />
      </div>
    </section>
    <DashboardProjects key={account} account={account} />
  </main>;

  return <main className={styles.choice}>
    <section className={styles.choicePanel} aria-labelledby="start-title">
      <div className={styles.choiceRobot} data-entry-robot="blue" aria-hidden="true" />
      <h1 id="start-title">어떻게 시작할까요?</h1>
      <div className={styles.choiceActions}>{choices}</div>
    </section>
  </main>;
}
