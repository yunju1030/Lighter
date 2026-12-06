"use client";

import { ArrowRight, FolderOpen, RotateCw, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { projectDetails } from "../../lib/project-details";
import { readDeviceProject, recentDeviceProjects, recentProjects, saveProject, type ProjectSummary } from "../../lib/project-storage";
import type { TeamLink } from "../../lib/team-project";
import { ProjectStatus, RecentProjects } from "./recent-projects";
import styles from "./dashboard-projects.module.css";

type Scope = "personal" | "team";
type Filter = Scope | "all";
type Device = Awaited<ReturnType<typeof recentDeviceProjects>>[number];

const filters = [{ value: "all", text: "전체" }, { value: "personal", text: "개인" }, { value: "team", text: "팀" }] as const;

async function teams(account: string | undefined, signal: AbortSignal): Promise<TeamLink[]> {
  const response = await fetch("/api/teams?repository=1", {
    signal, cache: "no-store", headers: account ? { "X-Lighter-Account": account } : undefined,
  });
  if (!response.ok) throw new Error("Team list unavailable");
  const { projects } = await response.json();
  if (!Array.isArray(projects)) throw new Error("Invalid team list");
  return projects;
}

async function devices(account?: string): Promise<Device[]> {
  const items = await recentDeviceProjects(account);
  return Promise.all(items.map(async (item) => {
    if (item.details) return item;
    const record = await readDeviceProject(item.id, account);
    return { ...item, details: record ? projectDetails(record) : undefined };
  }));
}

function Group({ scope, count, children }: { scope: Scope; count?: number; children: React.ReactNode }) {
  const personal = scope === "personal";
  return <section className={styles.group} aria-labelledby={"dashboard-" + scope}>
    <div className={styles.subhead}>
      <span className={styles.symbol} data-scope={scope} aria-hidden="true">
        {personal ? <FolderOpen size={17} /> : <UsersRound size={17} />}
      </span>
      <h3 id={"dashboard-" + scope}>{personal ? "개인 프로젝트" : "팀 프로젝트"}</h3>
      {count !== undefined && <span className={styles.count}>{count}개</span>}
    </div>
    {children}
  </section>;
}

export function DashboardProjects({ account }: { account?: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, refresh] = useState(0);
  const [accountList, setAccountList] = useState<ProjectSummary[] | null>();
  const [teamList, setTeamList] = useState<TeamLink[] | null>();
  const [deviceList, setDeviceList] = useState<Device[] | null>();
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    const load = <T,>(request: Promise<T>, set: (items: T | null) => void) => void request.then(
      (items) => { if (!controller.signal.aborted) set(items); },
      () => { if (!controller.signal.aborted) set(null); },
    );
    load(account ? recentProjects(account) : Promise.resolve([]), setAccountList);
    load(teams(account, controller.signal), setTeamList);
    load(devices(account), setDeviceList);
    return () => controller.abort();
  }, [account, attempt]);

  const visibleDevice = deviceList?.filter((item) => !accountList?.some(({ id }) => id === item.id)) ?? [];
  const empty = accountList && teamList && deviceList && !accountList.length && !teamList.length && !visibleDevice.length;
  async function copy(item: Device) {
    if (!account || busy) return;
    setBusy(item.id);
    setMessage(undefined);
    try {
      const record = await readDeviceProject(item.id, account);
      if (!record) throw new Error("기기에서 프로젝트를 찾을 수 없어요.");
      const { accountCopy, ...snapshot } = record;
      if (accountCopy && accountCopy.owner !== account) throw new Error("로그인한 계정을 확인해 주세요.");
      await saveProject(snapshot, account);
      refresh((n) => n + 1);
      setMessage({ text: "내 계정에 프로젝트를 저장했어요." });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "계정에 저장하지 못했어요.", error: true });
    } finally { setBusy(undefined); }
  }

  const loading = accountList === undefined || teamList === undefined || deviceList === undefined;
  return <section className={styles.projects} aria-labelledby="dashboard-projects-title">
    <header className={styles.header}>
      <h2 id="dashboard-projects-title">저장된 작업</h2>
      <div className={styles.filters} role="group" aria-label="프로젝트 필터" data-filter={filter}>
        {filters.map(({ value, text }) => <button key={value} type="button" aria-label={text + " 프로젝트"}
          aria-pressed={filter === value} onClick={() => setFilter(value)}>{text}</button>)}
      </div>
    </header>
    {loading && <p className={styles.feedback} role="status">목록을 불러오는 중이에요.</p>}
    {(accountList === null || teamList === null || deviceList === null) && <div className={styles.feedback}>
      <p role="alert">일부 프로젝트를 불러오지 못했어요.</p>
      <button className={styles.action} type="button" onClick={() => refresh((n) => n + 1)}><RotateCw size={14} aria-hidden="true" />다시 시도</button>
    </div>}
    {message && <p className={styles.feedback} role={message.error ? "alert" : "status"}>{message.text}</p>}
    {empty && <div className={styles.empty}><p>아직 프로젝트가 없어요.</p>
      <Link className={styles.action} href="/start">첫 프로젝트 만들기 <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>}
    <div className={styles.lists} data-filter={filter}>
      <div className={styles.listSlot} inert={filter === "team"} aria-hidden={filter === "team" || undefined}>
        <Group scope="personal" count={accountList?.length}>
          {accountList?.length ? <RecentProjects items={accountList} account={account} repository
            onDelete={(id) => setAccountList((current) => current?.filter((item) => item.id !== id))} /> :
            <p className={styles.feedback}>계정에 저장한 개인 프로젝트가 없어요.</p>}
        </Group>
      </div>
      <div className={styles.listSlot} inert={filter === "personal"} aria-hidden={filter === "personal" || undefined}>
        <Group scope="team" count={teamList?.length}>
          {teamList?.length ? <ul className={styles.teams}>{teamList.map((team) => <li key={team.id}>
            <Link href={"/teams/" + team.id + "?resume=1"} prefetch={false}>
              <FolderOpen size={17} aria-hidden="true" />
              <span><strong>{team.name}</strong><small>팀 {team.teamName ?? team.name}</small>
                <ProjectStatus details={team.details} saved={team.updatedAt ? Date.parse(team.updatedAt) : undefined} label="팀에 저장됨" /></span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </li>)}</ul> : <p className={styles.feedback}>만들거나 참여한 팀 프로젝트가 없어요.</p>}
        </Group>
      </div>
    </div>
    {filter !== "team" && visibleDevice.length > 0 && <section className={styles.device} aria-labelledby="dashboard-device">
      <h3 id="dashboard-device">이 기기에 저장된 작업</h3>
      <ul className={styles.deviceItems}>{visibleDevice.map((item) => <li key={item.id}>
        <div>{item.accountCopy ? <strong>{item.name}</strong> : <Link href={"/projects/" + item.id.slice(8) + "?resume=1&device=1"}
          prefetch={false}>{item.name}</Link>}
          <ProjectStatus details={item.details} saved={item.openedAt} label="이 기기에 저장됨" />
        </div>
        {account && <button className={styles.action} type="button" disabled={!!busy} onClick={() => void copy(item)}>
          {busy === item.id ? "저장 중…" : "내 계정에 저장"}
        </button>}
      </li>)}</ul>
    </section>}
  </section>;
}
