"use client";

import { Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { displayNameError, normalizeTeamCode, type TeamLink } from "../lib/team-project";

export function TeamSurface({ children }: { children: ReactNode }) {
  return <main className="import-page">
    <header className="topbar"><Link href="/" className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></Link></header>
    <div className="import-content">{children}</div>
  </main>;
}

export function TeamStart() {
  const [projects, setProjects] = useState<TeamLink[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/teams", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      setProjects(result.projects);
    }).catch(() => { if (!controller.signal.aborted) setError("참여한 팀 프로젝트를 불러오지 못했습니다."); });
    return () => controller.abort();
  }, []);
  return <TeamSurface>
    <Link className="sample-link start-back" href="/start">시작으로</Link>
    <h1>팀으로 시작</h1>
    <div className="start-options">
      <Link className="import-primary" href="/teams/new">새로 시작하기</Link>
      <Link className="import-secondary" href="/teams/join">코드로 참여하기</Link>
    </div>
    {error && <p className="import-error" role="alert">{error}</p>}
    {!!projects.length && <section className="recent-projects"><h2>참여한 팀 프로젝트</h2>
      <ul className="nav-list">{projects.map(({ id, name }) => (
        <li key={id}><Link className="nav-item recent-link" href={"/teams/" + id}>{name}</Link></li>
      ))}</ul>
    </section>}
  </TeamSurface>;
}

export function TeamJoin() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <TeamSurface>
    <Link className="sample-link start-back" href="/teams">팀 시작으로</Link>
    <h1>코드로 참여하기</h1>
    <form className="team-form" noValidate onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      const problem = displayNameError(name);
      if (problem) { setError(problem); return; }
      const normalized = normalizeTeamCode(code);
      if (!normalized) { setError("참여 코드를 입력해 주세요."); return; }
      setBusy(true);
      setError("");
      try {
        const response = await fetch("/api/teams/join", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: normalized, displayName: name.trim() }),
          signal: AbortSignal.timeout(25_000),
        });
        const result = await response.json();
        if (!response.ok) { setError(result.error); setBusy(false); return; }
        router.push("/teams/" + result.id);
      } catch { setError("팀에 참여하지 못했습니다. 다시 시도해 주세요."); setBusy(false); }
    }}>
      <label className="team-field">참여 코드
        <input required autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={30} disabled={busy}
          value={code} onChange={(event) => setCode(event.target.value)} />
      </label>
      <label className="team-field">표시 이름
        <input required autoComplete="nickname" maxLength={40} disabled={busy} value={name}
          onChange={(event) => setName(event.target.value)} />
      </label>
      {error && <p className="import-error" role="alert">{error}</p>}
      <button className="import-primary" disabled={busy} type="submit">{busy ? "참여 중…" : "팀 프로젝트 열기"}</button>
    </form>
  </TeamSurface>;
}
