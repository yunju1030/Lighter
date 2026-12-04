"use client";

import { FileArchive, FolderOpen, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readProject, type SavedProject } from "../lib/import-project";
import { readProjectRecord, recentProjects, saveProject } from "../lib/project-storage";
import type { Page, ProjectId } from "../lib/domain";
import { analyzeProject } from "../lib/analyze-project";
import { displayNameError } from "../lib/team-project";
import type { JourneyAnalysis } from "../lib/journey-analysis";
import { Workspace } from "./workspace";

export function ProjectEntry({ reason, team = false }: { reason?: string; team?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const archive = useRef<File | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState(reason ?? "");
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof readProject>> | null>(null);
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof recentProjects>>>([]);

  useEffect(() => {
    if (team) return;
    let active = true;
    void recentProjects().then((items) => {
      if (active) setRecent(items.sort((a, b) => b.openedAt - a.openedAt));
    }, () => {
      if (active) setError("브라우저 저장소를 열 수 없습니다. 사이트의 저장소 사용을 허용해 주세요.");
    });
    return () => { active = false; };
  }, [team]);

  async function persist(draft: Awaited<ReturnType<typeof readProject>>, entry: Page) {
    setPending(null);
    setStatus("화면과 동선 코드 분석 중");
    const project = { ...draft.project, entryPageId: entry.id };
    const screen = project.screens.find(({ pageId }) => pageId === entry.id)!;
    if (team && archive.current) {
      const form = new FormData();
      form.set("archive", archive.current);
      form.set("displayName", displayName.trim());
      form.set("entry", entry.id);
      try {
        const response = await fetch("/api/teams", { method: "POST", body: form, signal: AbortSignal.timeout(75_000) });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error ?? "팀 프로젝트를 저장하지 못했습니다. 다시 시도해 주세요.");
        router.push("/teams/" + result.id);
      } catch (error) {
        setError(error instanceof Error && /[가-힣]/.test(error.message) ? error.message :
          "팀 프로젝트를 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
        locked.current = false;
        setStatus("");
      }
      return;
    }
    let analysis: JourneyAnalysis | undefined;
    try {
      analysis = await analyzeProject(project, draft.blobs, async (graph) => {
        setStatus("AI가 확인된 연결을 흐름으로 묶는 중");
        const response = await fetch("/api/journey-analysis", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entry: graph.entry, screens: graph.screens, links: graph.links }),
          signal: AbortSignal.timeout(16_000),
        });
        return response.ok ? (await response.json()).journeys : null;
      });
    } catch {
      // Navigation remains usable even when a source graph could not be produced.
    }
    setStatus("프로젝트 저장 중");
    try {
      await saveProject({ project, blobs: draft.blobs, directories: draft.directories, analysis,
        lastScreen: screen.id, canvasView: { journeyIndex: "summary" } });
    } catch {
      setError("프로젝트를 저장하지 못했습니다. 브라우저 저장 공간을 확보하거나 저장 권한을 확인한 뒤 다시 가져와 주세요.");
      locked.current = false;
      setStatus("");
      return;
    }
    router.push("/projects/" + project.id.slice(8));
  }

  function checkName() {
    if (!team) return true;
    const message = displayNameError(displayName);
    if (!message) return true;
    setError(message);
    nameInput.current?.focus();
    return false;
  }

  async function start(file?: File, sample = false) {
    if (locked.current || (!file && !sample) || !checkName()) return;
    locked.current = true;
    setError("");
    try {
      if (sample) {
        setStatus("샘플 ZIP 불러오는 중");
        try {
          const response = await fetch("/samples/studio-pass.zip", { signal: AbortSignal.timeout(15_000) });
          if (!response.ok) throw new Error();
          file = new File([await response.blob()], "Studio Pass.zip");
        } catch {
          throw new Error("샘플 ZIP을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도하거나 내 ZIP을 선택해 주세요.");
        }
      }
      archive.current = file!;
      const draft = await readProject(file!, setStatus);
      if (draft.entry) await persist(draft, draft.entry);
      else {
        setStatus("");
        setPending(draft);
      }
    } catch (error) {
      setError(error instanceof Error && /[가-힣]/.test(error.message)
        ? error.message : "프로젝트를 읽지 못했습니다. ZIP을 다시 선택해 주세요.");
      setStatus("");
      locked.current = false;
    }
  }

  return (
    <main className="import-page">
      <header className="topbar"><div className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></div></header>
      <div className="import-content">
        <Link className="sample-link start-back" href={team ? "/teams" : "/"}>시작으로</Link>
        <h1>{team ? "팀 프로젝트 만들기" : "프로젝트 가져오기"}</h1>
        {team && <label className="team-field">표시 이름
          <input ref={nameInput} required autoComplete="nickname" maxLength={40} value={displayName}
            disabled={!!status || !!pending} onChange={(event) => setDisplayName(event.target.value)} />
        </label>}
        <noscript><p className="import-error" role="alert">JavaScript가 꺼져 있어 프로젝트를 열 수 없습니다. 이 사이트에서 JavaScript를 켠 뒤 새로고침해 주세요.</p></noscript>
        {error && <p className="import-error" role="alert">{error}</p>}
        {pending ? (
          <section className="entry-picker" aria-label="시작 페이지 선택">
            <h2>처음 열 HTML 페이지를 선택하세요</h2>
            <p>ZIP에 여러 HTML 파일이 있어 시작 페이지를 자동으로 정할 수 없습니다.</p>
            <ul className="nav-list">{pending.project.pages.map((page) =>
              <li key={page.id}><button className="nav-item" onClick={() => void persist(pending, page)}>
                {pending.project.files.find(({ id }) => id === page.entryFileId)?.path}
              </button></li>)}</ul>
            <button className="import-secondary" onClick={() => { setPending(null); locked.current = false; }}>다른 ZIP 선택</button>
          </section>
        ) : (
          <>
            <section className={`import-drop${dragging ? " is-dragging" : ""}`}
              onDragOver={(event) => { event.preventDefault(); if (!locked.current) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                if (locked.current) return;
                const files = event.dataTransfer.files;
                if (files.length !== 1) setError("프로젝트 ZIP을 한 번에 하나씩 놓아 주세요.");
                else void start(files[0]);
              }}>
              <FileArchive size={28} />
              <p>ZIP 파일을 여기에 놓거나 선택하세요.</p>
              <small>정적 HTML·CSS·JS · ZIP 최대 20 MB · 압축 해제 최대 80 MB · 최대 1,000개 항목</small>
              <input ref={input} type="file" hidden accept=".zip,application/zip" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void start(file);
              }} />
              <button className="import-primary" disabled={!!status} onClick={() => { if (checkName()) input.current?.click(); }}>프로젝트 ZIP 가져오기</button>
              {status && <p className="import-progress" role="status">{status}</p>}
            </section>
            {!team && <button className="import-secondary" disabled={!!status} onClick={() => void start(undefined, true)}>샘플 열기</button>}
          </>
        )}
        {!!recent.length && <section className="recent-projects"><h2>최근 프로젝트</h2>
          <ul className="nav-list">{recent.map(({ id, name }) => (
            <li key={id}><a className="nav-item recent-link" href={"/projects/" + id.slice(8)}><FolderOpen size={17} /> {name}</a></li>
          ))}</ul>
        </section>}
      </div>
    </main>
  );
}

export function OpenProject({ id }: { id: string }) {
  const [record, setRecord] = useState<SavedProject | undefined>();
  const [reason, setReason] = useState("");
  useEffect(() => {
    let active = true;
    void readProjectRecord(`project:${id}` as ProjectId).then((value) => {
      if (!active) return;
      if (!value?.project.screens.length) setReason("이 브라우저에서 프로젝트를 찾을 수 없습니다. ZIP을 다시 가져와 주세요.");
      else setRecord(value);
    }, () => {
      if (active) setReason("저장된 프로젝트를 읽을 수 없습니다. 저장 권한을 확인하거나 ZIP을 다시 가져와 주세요.");
    });
    return () => { active = false; };
  }, [id]);

  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    return <ProjectEntry reason="프로젝트 주소가 올바르지 않습니다. 최근 프로젝트를 열거나 ZIP을 다시 가져와 주세요." />;
  }
  if (reason) return <ProjectEntry reason={reason} />;
  if (!record) return <main className="import-content" role="status">저장된 프로젝트 여는 중</main>;
  return <Workspace key={record.project.id} record={record} />;
}
