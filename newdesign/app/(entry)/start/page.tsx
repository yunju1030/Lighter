import { ArrowLeft, UserRound, UsersRound } from "lucide-react";
import { FlightLink } from "../../intro/flight-link";
import { EntryCard } from "../../../components/entry/entry-layout";
import { signedInAccountId } from "../../../server/auth";
import styles from "../../../components/entry/entry.module.css";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  const account = await signedInAccountId();
  const choices = <>
    <EntryCard href={account ? "/personal" : "/auth?mode=personal"} icon={<UserRound size={23} aria-hidden="true" />}
      title="개인으로 시작" description="내 프로젝트를 가져와 검토해요." />
    <EntryCard href={account ? "/teams" : "/auth?mode=team"} icon={<UsersRound size={23} aria-hidden="true" />}
      title="팀으로 시작" description="팀을 만들거나 진행 중인 검토에 참여해요." />
  </>;

  return <main className={styles.choice} data-flight-content="start">
    <section className={styles.choicePanel} aria-labelledby="start-title">
      <div className={styles.choiceRobot} data-flight-dock="start" data-flight-look="right" aria-hidden="true" />
      <FlightLink href="/projects" prefetch className={styles.back}><ArrowLeft size={15} aria-hidden="true" /> 나의 저장소</FlightLink>
      <h1 id="start-title">어떻게 시작할까요?</h1>
      <div className={styles.choiceActions}>{choices}</div>
    </section>
  </main>;
}
