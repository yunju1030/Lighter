import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./entry.module.css";
import journey from "./entry-journey.module.css";

export function EntryCard({ href, icon, title, description }: {
  href: string;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return <Link className={styles.card + " " + journey.card} href={href} data-entry-gaze-card>
    <span className={styles.cardIcon}>{icon}</span>
    <span><strong>{title}</strong><small>{description}</small></span>
    <ArrowRight className={styles.cardArrow} size={18} aria-hidden="true" />
  </Link>;
}

export function EntryLayout({ mode, title, backControl, children }: {
  mode: "personal" | "team" | "team-upload" | "team-join";
  title: string;
  backControl?: ReactNode;
  children: ReactNode;
}) {
  const teamChild = mode === "team-upload" || mode === "team-join";
  const showGroup = mode === "team" || mode === "team-join";
  return <main className={styles.mode + (showGroup ? " " + journey.teamMode : "")} data-entry-mode={mode}>
    <div className={styles.modeContent}>
      {backControl ?? <Link className={styles.back} href={teamChild ? "/teams" : "/start"}>
        <ArrowLeft size={15} aria-hidden="true" /> {teamChild ? "팀 프로젝트 목록" : "시작 화면으로"}
      </Link>}
      <h1>{title}</h1>
      {children}
    </div>
    {showGroup && <div className={styles.robotStage + " " + journey.group} aria-hidden="true">
      <div className={styles.blueSlot} data-entry-robot="blue" />
      <div className={styles.greenSlot} data-entry-robot="green" />
      <div className={styles.redSlot} data-entry-robot="red" />
    </div>}
  </main>;
}
