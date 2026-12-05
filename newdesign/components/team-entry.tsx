"use client";

import { ArrowRight, FolderOpen, KeyRound, Plus, Zap } from "lucide-react";
import { EntryCard, EntryLayout } from "./entry/entry-layout";
import styles from "./entry/entry.module.css";
import Link from "next/link";
import { enterProjection } from "./entry/project-projection";
import journey from "./entry/entry-journey.module.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { displayNameError, normalizeTeamCode, type TeamLink } from "../lib/team-project";

export function TeamSurface({ children }: { children: ReactNode }) {
  return <main className="import-page">
    <header className="topbar"><Link href="/" className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></Link></header>
    <div className="import-content">{children}</div>
  </main>;
}

export function TeamStart() {
  const [projects, setProjects] = useState<TeamLink[] | null>(null);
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
  return <EntryLayout mode="team" title="팀으로 시작">
    <div className={styles.modeActions} data-entry-destination>
      <EntryCard href="/teams/new" icon={<Plus size={23} aria-hidden="true" />}
        title="새 검토 시작" description="ZIP 또는 Figma 프레임을 가져와 팀 검토를 시작해요." />
      <EntryCard href="/teams/join" icon={<KeyRound size={22} aria-hidden="true" />}
        title="코드로 참여" description="받은 참여 코드로 진행 중인 팀 검토를 열어요." />
    </div>
    <section className={styles.projects} aria-labelledby="team-projects-title">
      <h2 id="team-projects-title">참여한 팀 프로젝트</h2>
      {error ? <p role="alert">{error}</p> : !projects ? <p role="status">팀 프로젝트를 불러오는 중입니다.</p> :
        projects.length === 0 ? <p>아직 참여한 팀 프로젝트가 없어요.</p> :
        <ul>{projects.map(({ id, name }) => (
          <li key={id}><Link href={"/teams/" + id}>
            <FolderOpen size={17} aria-hidden="true" /> {name}<ArrowRight size={15} aria-hidden="true" />
          </Link></li>
        ))}</ul>}
    </section>
  </EntryLayout>;
}

export function TeamJoin() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState({ code: "", name: "", request: "" });
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const normalized = normalizeTeamCode(code);
    const codeError = !normalized ? "초대 코드를 입력해 주세요." : /^[A-F0-9]{16}$/.test(normalized)
      ? "" : "16자리 초대 코드를 확인해 주세요.";
    const nameError = displayNameError(name);
    setErrors({ code: codeError, name: nameError, request: "" });
    if (codeError || nameError) {
      (codeError ? codeInput : nameInput).current?.focus();
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/teams/join", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: normalized, displayName: name.trim() }),
        signal: AbortSignal.timeout(25_000),
      });
      const result = await response.json();
      if (!response.ok) {
        const field = response.status === 404 ? "code" :
          response.status === 400 ? (/이름/.test(result.error) ? "name" : "code") : "request";
        setErrors((current) => ({ ...current, [field]: result.error || "잠시 뒤 다시 시도해 주세요." }));
      } else {
        const path = "/teams/" + result.id;
        enterProjection(path, codeInput.current?.form ?? null, "팀 참여 완료", router.push);
        return;
      }
    } catch {
      setErrors((current) => ({ ...current, request: "팀에 참여하지 못했습니다. 다시 시도해 주세요." }));
    }
    submitting.current = false;
    setBusy(false);
  }

  return <EntryLayout mode="team-join" title="코드로 참여">
    <form className={journey.join} data-entry-join data-entry-destination noValidate onSubmit={join}>
      <label htmlFor="team-invite">초대 코드</label>
      <input id="team-invite" ref={codeInput} className={journey.code} required
        value={code} placeholder="0000-0000-0000-0000" maxLength={64} autoCapitalize="characters"
        autoComplete="off" spellCheck={false} readOnly={busy}
        aria-invalid={!!errors.code} aria-describedby={errors.code ? "invite-error" : undefined}
        onChange={(event) => { setCode(event.target.value); setErrors((old) => ({ ...old, code: "", request: "" })); }} />
      {errors.code && <p id="invite-error" role="alert">{errors.code}</p>}
      <label htmlFor="team-nickname">표시 이름</label>
      <input id="team-nickname" ref={nameInput} required autoComplete="nickname" maxLength={40}
        value={name} readOnly={busy}
        aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-error" : undefined}
        onChange={(event) => { setName(event.target.value); setErrors((old) => ({ ...old, name: "", request: "" })); }} />
      {errors.name && <p id="name-error" role="alert">{errors.name}</p>}
      {errors.request && <p role="alert">{errors.request}</p>}
      <button type="submit" className="import-primary" disabled={busy}>
        {busy ? "참여 중…" : "참여하기"} <ArrowRight size={16} aria-hidden="true" />
      </button>
    </form>
  </EntryLayout>;
}
