"use client";

import { ArrowRight, FolderOpen, RotateCw, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { recentProjects, type ProjectSummary } from "../../lib/project-storage";
import type { TeamLink } from "../../lib/team-project";
import { RecentProjects } from "./recent-projects";
import styles from "./dashboard-projects.module.css";

type Scope = "personal" | "team";
type Filter = Scope | "all";
type Result = { kind: "personal"; items: ProjectSummary[] } | { kind: "team"; items: TeamLink[] } | { kind: "error" };

const filters = [
  { value: "all", text: "전체" },
  { value: "personal", text: "개인" },
  { value: "team", text: "팀" },
] as const;

async function loadList(scope: Scope, account: string, signal: AbortSignal): Promise<Result> {
  if (scope === "personal") return { kind: scope, items: await recentProjects(account) };
  const response = await fetch("/api/teams", {
    signal, cache: "no-store", credentials: "same-origin", headers: { "X-Lighter-Account": account },
  });
  if (!response.ok) throw new Error("Team list unavailable");
  const { projects } = await response.json();
  if (!Array.isArray(projects)) throw new Error("Invalid team list");
  return { kind: scope, items: projects };
}

function ProjectList({ scope, account, hidden }: { scope: Scope; account: string; hidden: boolean }) {
  const personal = scope === "personal";
  const label = personal ? "개인 프로젝트" : "팀 프로젝트";
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadList(scope, account, controller.signal).then(
      (list) => { if (!controller.signal.aborted) setResult(list); },
      () => { if (!controller.signal.aborted) setResult({ kind: "error" }); },
    );
    return () => controller.abort();
  }, [scope, account, attempt]);

  return <section className={styles.group} aria-labelledby={"dashboard-" + scope} hidden={hidden}>
    <div className={styles.subhead}>
      <span className={styles.symbol} data-scope={scope} aria-hidden="true">
        {personal ? <FolderOpen size={17} /> : <UsersRound size={17} />}
      </span>
      <h3 id={"dashboard-" + scope}>{label}</h3>
      {result && result.kind !== "error" && <span className={styles.count}>{result.items.length}개</span>}
    </div>
    {!result ? <p className={styles.feedback} role="status">목록을 불러오는 중이에요.</p> :
      result.kind === "error" ? <div className={styles.feedback}>
        <p role="alert">{label}를 불러오지 못했어요.</p>
        <button className={styles.action} type="button" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>
          <RotateCw size={14} aria-hidden="true" />다시 시도
        </button>
      </div> :
      result.items.length === 0 ? <div className={styles.feedback}>
        <p>{personal ? "아직 개인 프로젝트가 없어요." : "아직 참여한 팀 프로젝트가 없어요."}</p>
        <Link className={styles.action} href={personal ? "/personal" : "/teams/join"}>
          {personal ? "프로젝트 가져오기" : "코드로 참여"} <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div> :
      result.kind === "personal" ? <RecentProjects items={result.items} account={account}
        onDelete={(id) => setResult((current) => current?.kind === "personal" ?
          { ...current, items: current.items.filter((item) => item.id !== id) } : current)} /> :
      <ul className={styles.teams}>{result.items.map((team) => <li key={team.id}>
        <Link href={"/teams/" + team.id} prefetch={false}>
          <FolderOpen size={17} aria-hidden="true" /><span>{team.name}</span><ArrowRight size={15} aria-hidden="true" />
        </Link>
      </li>)}</ul>}
  </section>;
}

export function DashboardProjects({ account }: { account: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  return <section className={styles.projects} aria-labelledby="dashboard-projects-title">
    <header className={styles.header}>
      <h2 id="dashboard-projects-title">진행 중인 프로젝트</h2>
      <div className={styles.filters} role="group" aria-label="프로젝트 필터">
        {filters.map(({ value, text }) => <button key={value} type="button" aria-label={text + " 프로젝트"}
          aria-pressed={filter === value} onClick={() => setFilter(value)}>{text}</button>)}
      </div>
    </header>
    <div className={styles.lists} data-filter={filter}>
      <ProjectList key={"personal:" + account} account={account} scope="personal" hidden={filter === "team"} />
      <ProjectList key={"team:" + account} account={account} scope="team" hidden={filter === "personal"} />
    </div>
  </section>;
}
