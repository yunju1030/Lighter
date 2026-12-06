"use client";

import { ArrowLeft, FileArchive, FolderOpen, Upload, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { readProject, hasControl, type SavedProject } from "../lib/import-project";
import { readProjectRecord, recentProjects, saveProject } from "../lib/project-storage";
import type { Page, ProjectId } from "../lib/domain";
import { analyzeProject } from "../lib/analyze-project";
import { inspectPersonalImport, personalImportMessage, type PersonalImportCheckpoint } from "../lib/personal-import-review";
import { displayNameError } from "../lib/team-project";
import type { JourneyAnalysis } from "../lib/journey-analysis";
import { Workspace } from "./workspace";
import { EntryLayout } from "./entry/entry-layout";
import { dismissHandoff, enterProjection, prepareProjection } from "./entry/project-projection";
import { ProjectWait } from "./entry/project-wait";
import { GuestProjectImport, RecentProjects } from "./entry/recent-projects";
import { FigmaImport, FigmaImportButton } from "./figma-import";
import sources from "./figma-import.module.css";
import upload from "./entry/upload.module.css";
import styles from "./entry/entry.module.css";

function makeScan(team: boolean) {
  const started = performance.now();
  if (!team) return { started, points: [{ color: "blue", x: .5, span: 1, delay: 0, phase: 0 }] };
  // Vary the division and the assignment once per ZIP. Each lane runs the full depth of the card.
  const edges = [0, 1 / 3 + (Math.random() - .5) * .044, 2 / 3 + (Math.random() - .5) * .044, 1];
  const lanes = edges.slice(1).map((end, i) => ({ x: (end + edges[i]) / 2, span: end - edges[i] }));
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  return {
    started,
    points: ["blue", "green", "red"].map((color, i) => ({
      color, ...lanes[i], delay: i * .12, phase: i * 1.15 + Math.random() * .28,
    })),
  };
}

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function projectParent(value: string | null | undefined) {
  return value && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value) ? value : undefined;
}

export function ProjectEntry({ reason, team = false, entryLayout = false, account, defaultMemberName = "", initialQuery }: {
  reason?: string; team?: boolean; entryLayout?: boolean; account?: string; defaultMemberName?: string;
  initialQuery?: { import?: string | string[]; parent?: string | string[] };
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const drop = useRef<HTMLElement>(null);
  const locked = useRef(false);
  const archive = useRef<File | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const [projectName, setProjectName] = useState("");
  const [titleError, setTitleError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(defaultMemberName);
  const [status, setStatus] = useState("");
  const [fileName, setFileName] = useState("");
  const [scan, setScan] = useState<ReturnType<typeof makeScan> | null>(null);
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState(reason ?? "");
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof readProject>> | null>(null);
  const [canRetryInspection, setCanRetryInspection] = useState(false);
  const retryImport = useRef<{ record: SavedProject; message: string; checkpoint: PersonalImportCheckpoint; parent?: string } | null>(null);
  const [source, setSource] = useState<"zip" | "figma">(() =>
    firstParam(initialQuery?.import) === "figma" ? "figma" : "zip");
  const figmaButton = useRef<HTMLButtonElement>(null);
  const restoreTriggerFocus = useRef(false);
  const [focusFigma, setFocusFigma] = useState(false);
  const [importingFrame, setImportingFrame] = useState(false);
  const [parent, setParent] = useState(() => projectParent(firstParam(initialQuery?.parent)));
  const figmaDraftKey = `lighter:figma-import:${team ? "team" : "personal"}:${parent || "new"}`;
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof recentProjects>>>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState("");
  const [listAttempt, setListAttempt] = useState(0);

  useEffect(() => {
    const path = window.location.pathname;
    function restore(fromHistory: boolean) {
      if (location.pathname !== path) return;
      const query = new URLSearchParams(location.search);
      const figma = query.get("import") === "figma";
      setSource(figma ? "figma" : "zip");
      setParent(projectParent(query.get("parent")));
      if (fromHistory) {
        setFocusFigma(figma);
        setError("");
        restoreTriggerFocus.current = !figma;
        if (!figma) setImportingFrame(false);
      }
    }
    restore(false);
    const restoreDraft = requestAnimationFrame(() => {
      if (new URLSearchParams(location.search).get("import") !== "figma") return;
      try {
        const draft = JSON.parse(sessionStorage.getItem(figmaDraftKey) || "null");
        if (typeof draft?.title === "string") setProjectName(draft.title);
        if (team && typeof draft?.member === "string") setDisplayName(draft.member);
      } catch { /* The form also works when storage is unavailable. */ }
    });
    const pop = () => restore(true);
    window.addEventListener("popstate", pop);
    return () => {
      cancelAnimationFrame(restoreDraft);
      window.removeEventListener("popstate", pop);
    };
  }, [team, figmaDraftKey]);

  useEffect(() => {
    if (source === "zip" && restoreTriggerFocus.current) {
      restoreTriggerFocus.current = false;
      figmaButton.current?.focus({ preventScroll: true });
    }
  }, [source]);

  useEffect(() => {
    if (team) return;
    let active = true;
    void recentProjects(account).then((items) => {
      if (active) setRecent(items.sort((a, b) => b.openedAt - a.openedAt));
    }, () => {
      if (active) setRecentError(account ? "계정의 프로젝트 목록을 불러오지 못했어요. 연결을 확인해 주세요." : "브라우저 저장소를 열 수 없습니다. 사이트의 저장소 사용을 허용해 주세요.");
    }).finally(() => { if (active) setRecentLoading(false); });
    return () => { active = false; };
  }, [account, team, listAttempt]);

  function openScreeningRoom(path: string) {
    if (drop.current?.isConnected) enterProjection(path, drop.current, "시사실을 준비하고 있어요", router.push);
  }

  async function finishPersonalImport() {
    const attempt = retryImport.current;
    if (!attempt) return;
    const { record, message, checkpoint, parent: parentId } = attempt;
    const { project } = record;
    locked.current = true;
    setError("");
    setStatus(message);
    let stage = "다크패턴 검사";
    try {
      record.personalImportReview ??= await inspectPersonalImport(record, checkpoint);
      stage = "검사 결과 저장";
      setStatus("검사 결과를 저장하고 있어요.");
      if (parentId) {
        const original = await readProjectRecord(`project:${parentId}`, account);
        if (!original) throw new Error("가져올 개인 프로젝트를 찾을 수 없어요.");
        project.parentProjectId = original.project.parentProjectId ?? original.project.id;
      }
      await saveProject(record, account);
      retryImport.current = null;
      setCanRetryInspection(false);
      openScreeningRoom("/projects/" + project.id.slice(8));
    } catch (failure) {
      setCanRetryInspection(true);
      setError(`${stage} 단계에서 문제가 생겼어요. ${failure instanceof Error ? failure.message : ""}`);
      setStatus("");
      locked.current = false;
    }
  }

  async function persist(draft: Awaited<ReturnType<typeof readProject>>, entry: Page) {
    const importUrl = location.href;
    const project = { ...draft.project, name: projectName.trim() || draft.project.name, entryPageId: entry.id };
    const inspectZip = !team && !project.figma;
    const readingMessage = "페이지가 어떤 순서로 이어지는지 살펴보고 있어요.";
    const showZipAnalysis = entryLayout && !project.figma;
    setPending(null);
    if (showZipAnalysis) setScan((active) => active ?? makeScan(team));
    setStatus(inspectZip ? readingMessage : "화면과 동선 코드 분석 중");

    function openResult(path: string) {
      if (project.figma) {
        try { sessionStorage.removeItem(figmaDraftKey); } catch { /* No draft to clear. */ }
      }
      if (location.href !== importUrl) {
        locked.current = false;
        setStatus("");
        return;
      }
      if (project.figma) router.push(path);
      else openScreeningRoom(path);
    }

    const screen = project.screens.find(({ pageId }) => pageId === entry.id)!;
    if (team && archive.current) {
      setStatus("팀 프로젝트의 페이지와 연결을 분석하고 저장하는 중");
      const form = new FormData();
      form.set("archive", archive.current);
      form.set("displayName", displayName.trim() || defaultMemberName || "팀 개설자");
      if (projectName.trim()) form.set("projectName", projectName.trim());
      form.set("entry", entry.id);
      if (parent) form.set("parent", parent);
      try {
        const response = await fetch("/api/teams", { method: "POST", body: form, signal: AbortSignal.timeout(75_000) });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error ?? "팀 프로젝트를 저장하지 못했습니다. 다시 시도해 주세요.");
        openResult("/teams/" + result.id);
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
      if (!project.figma) analysis = await analyzeProject(project, draft.blobs, async (graph) => {
        if (!inspectZip) setStatus("AI가 확인된 연결을 흐름으로 묶는 중");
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
    if (inspectZip) {
      const message = personalImportMessage(analysis?.journeys.map(({ name }) => name) ?? []);
      const record: SavedProject = {
        project, blobs: draft.blobs, directories: draft.directories, analysis, lastScreen: screen.id,
        // eslint-disable-next-line react-hooks/purity -- This timestamp is captured after a user-initiated import finishes reading.
        openedAt: Date.now(), openScreenIds: project.screens.map(({ id }) => id), canvasView: { journeyIndex: "summary" },
      };
      retryImport.current = { record, message, parent, checkpoint: { completed: new Map(), limitations: new Map() } };
      await finishPersonalImport();
      return;
    }
    setStatus("프로젝트 저장 중");
    try {
      if (parent) {
        const original = await readProjectRecord(`project:${parent}`, account);
        if (!original) throw new Error("가져올 개인 프로젝트를 찾을 수 없어요.");
        project.parentProjectId = original.project.parentProjectId ?? original.project.id;
      }
      await saveProject({ project, blobs: draft.blobs, directories: draft.directories, analysis,
        lastScreen: screen.id, canvasView: { journeyIndex: project.figma ? null : "summary" } }, account);
    } catch {
      setError(account ? "계정에 프로젝트를 저장하지 못했어요. 연결과 로그인 상태를 확인해 주세요." : "프로젝트를 저장하지 못했습니다. 브라우저 저장 공간을 확보하거나 저장 권한을 확인한 뒤 다시 가져와 주세요.");
      locked.current = false;
      setStatus("");
      return;
    }
    openResult("/projects/" + project.id.slice(8));
  }

  function checkName(sample = false) {
    const title = projectName.trim();
    const titleIssue = !title && !sample && !parent ? "저장할 프로젝트 이름을 입력해 주세요."
      : title.length > 100 || hasControl(title) ? "프로젝트 이름은 한 줄로 100자까지 입력해 주세요." : "";
    if (titleIssue) {
      setTitleError(titleIssue);
      titleInput.current?.focus();
      return false;
    }
    if (!team || parent || !displayName.trim()) return true;
    const message = displayNameError(displayName);
    if (!message) return true;
    setNameError(message);
    nameInput.current?.focus();
    return false;
  }

  function rememberFigmaDraft(title: string, member: string) {
    try { sessionStorage.setItem(figmaDraftKey, JSON.stringify({ title, member })); } catch { /* Optional across OAuth redirects. */ }
  }

  function chooseSource(next: "zip" | "figma") {
    const url = new URL(window.location.href);
    if (next === "figma") {
      const returnTo = url.href;
      url.searchParams.set("import", "figma");
      rememberFigmaDraft(projectName, displayName);
      window.history.pushState({ lighterImportReturn: returnTo }, "", url);
    } else {
      url.searchParams.delete("import");
      if (window.history.state?.lighterImportReturn === url.href) {
        window.history.back();
      } else window.history.replaceState(null, "", url);
    }
    setError("");
    setFocusFigma(next === "figma");
    restoreTriggerFocus.current = next === "zip";
    setImportingFrame(false);
    setSource(next);
  }

  async function start(file?: File, sample = false) {
    if (locked.current || (!file && !sample) || !checkName(sample)) return;
    locked.current = true;
    retryImport.current = null;
    setCanRetryInspection(false);
    setError("");
    setScan(null);
    setFileName(file?.name ?? "Studio Pass.zip");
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
      let beganReading = false;
      const draft = await readProject(file!, (message) => {
        if (!beganReading && entryLayout) {
          setScan(makeScan(team));
          prepareProjection(team);
        }
        beganReading = true;
        setStatus(message);
      });
      if (draft.entry) await persist(draft, draft.entry);
      else if (!team && !draft.project.figma) await persist(draft, draft.project.pages[0]);
      else {
        setScan(null);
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

  const controls = <>
    <div className={upload.names}>
      <label className="team-field">{parent ? "작업 이름 (선택)" : "프로젝트 이름"}
        <input ref={titleInput} value={projectName} required={!parent} maxLength={100} autoComplete="off"
          placeholder={parent ? "예: 결제 화면 2차 검토" : "예: 주문·결제 화면 검토"}
          aria-invalid={!!titleError} aria-describedby={titleError ? "project-name-error" : undefined}
          disabled={!!status || !!pending || importingFrame} onChange={(event) => {
            const title = event.target.value;
            setProjectName(title); setTitleError("");
            if (source === "figma") rememberFigmaDraft(title, displayName);
          }} />
        {titleError && <span className={upload.fieldError} id="project-name-error" role="alert">{titleError}</span>}
      </label>
      {team && !parent && <label className="team-field">팀에서 쓸 표시 이름 (선택)
        <input ref={nameInput} autoComplete="nickname" maxLength={40} value={displayName}
          placeholder={defaultMemberName || "팀 개설자"}
          aria-invalid={!!nameError} aria-describedby={nameError ? "display-name-error" : undefined}
          disabled={!!status || !!pending || importingFrame} onChange={(event) => {
            const member = event.target.value;
            setDisplayName(member); setNameError("");
            if (source === "figma") rememberFigmaDraft(projectName, member);
          }} />
        {nameError && <span className={upload.fieldError} id="display-name-error" role="alert">{nameError}</span>}
      </label>}
    </div>
    <noscript><p className="import-error" role="alert">JavaScript가 꺼져 있어 프로젝트를 열 수 없습니다. 이 사이트에서 JavaScript를 켠 뒤 새로고침해 주세요.</p></noscript>
    {error && (!entryLayout || pending || source === "figma") && <p className="import-error" role="alert">{error}</p>}
    {pending ? (
      <section className="entry-picker" aria-label="시작 페이지 선택">
        <h2>처음 열 HTML 페이지를 선택하세요</h2>
        {entryLayout && <p className={styles.importFile}>{fileName}</p>}
        <p>ZIP에 여러 HTML 파일이 있어 시작 페이지를 자동으로 정할 수 없습니다.</p>
        <ul className="nav-list">{pending.project.pages.map((page) =>
          <li key={page.id}><button className="nav-item" onClick={() => void persist(pending, page)}>
            {pending.project.files.find(({ id }) => id === page.entryFileId)?.path}
          </button></li>)}</ul>
        <button className="import-secondary" onClick={() => { setPending(null); setFileName(""); locked.current = false; }}>다른 ZIP 선택</button>
      </section>
    ) : source === "figma" ? (
      <FigmaImport team={team ? parent : undefined} processing={status} onImporting={setImportingFrame} focusHeading={focusFigma}
        next={(team ? "/teams/new" : "/personal") + "?" + new URLSearchParams({ import: "figma", ...(parent ? { parent } : {}) })}
        onBeforeImport={checkName} onImport={(file) => start(file)} />
    ) : (
      <>
        <div className={entryLayout ? styles.uploadCard : undefined}>
          {entryLayout && <div className={styles.uploadRobots} aria-hidden="true">
            {team && <i data-entry-robot="green" />}
            <i data-entry-robot="blue" />
            {team && <i data-entry-robot="red" />}
          </div>}
          <section ref={drop} aria-busy={!!status} className={`import-drop${dragging ? " is-dragging" : ""}`}
            data-entry-drop={entryLayout ? "" : undefined}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              if (!locked.current) setDragging(true);
            }}
            onDragLeave={(event) => {
              if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (locked.current) return;
              const files = event.dataTransfer.files;
              if (files.length !== 1) setError("프로젝트 ZIP을 한 번에 하나씩 놓아 주세요.");
              else void start(files[0]);
            }}>
            {entryLayout && status && scan && <div className={upload.scanLayer} data-entry-scan={scan.started} aria-hidden="true">
              {scan.points.map(({ color, x, span, delay, phase }) => <i key={scan.started + color} className={upload.trace}
                data-entry-scan-point={color} data-full={!team || undefined}
                style={{ "--spot-x": (x * 100) + "%", "--spot-width": span * 96 + "%",
                  "--scan-offset": (-phase * .45 + delay) + "s", "--lamp-delay": delay + "s" } as CSSProperties} />)}
            </div>}
            {entryLayout ? <span className={upload.folder} aria-hidden="true">
              <i className={upload.folderBack} /><i className={upload.folderLeaf} /><b className={upload.folderFront}>ZIP</b>
            </span> : <FileArchive size={28} aria-hidden="true" />}
            <p className={entryLayout ? upload.title : undefined}>{entryLayout
              ? (status && scan ? "ZIP 분석 중" : fileName || "ZIP 파일을 여기에 놓으세요") : "ZIP 파일을 여기에 놓거나 선택하세요."}</p>
            {entryLayout && <div role="status" aria-live="polite">
              {status ? <><span className={upload.status}>{status}</span>
                {scan && fileName && <div className={upload.details}>{fileName}</div>}</> :
                <small className={upload.details}>정적 HTML·CSS·JS · ZIP 최대 20 MB · 압축 해제 최대 80 MB · 최대 1,000개 항목</small>}
            </div>}
            {!entryLayout && <small>정적 HTML·CSS·JS · ZIP 최대 20 MB · 압축 해제 최대 80 MB · 최대 1,000개 항목</small>}
            {entryLayout && error && <p className={upload.fileError} role="alert">{error}</p>}
            {error && canRetryInspection && <button className="import-secondary" type="button"
              onClick={() => { if (!locked.current) void finishPersonalImport(); }}>다시 시도</button>}
            <input ref={input} type="file" hidden accept=".zip,application/zip" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void start(file);
            }} />
            <button className={entryLayout ? `import-primary ${upload.select}` : "import-primary"} disabled={!!status}
              onClick={() => { if (checkName()) input.current?.click(); }}>
              {entryLayout && <Upload size={16} aria-hidden="true" />}
              {entryLayout && error ? "ZIP 다시 선택하기" : "ZIP 파일 가져오기"}
            </button>
            {!entryLayout && status && <p className="import-progress" role="status">{status}</p>}
          </section>
        </div>
        {entryLayout ? <div className={sources.alternatives}>
          <FigmaImportButton ref={figmaButton} disabled={!!status} onClick={() => chooseSource("figma")} />
          {!team && <button className={sources.sample} type="button" disabled={!!status} onClick={() => void start(undefined, true)}>
            <FolderOpen size={16} aria-hidden="true" /> 샘플 열기
          </button>}
        </div> : !team && <button className="import-secondary" disabled={!!status} onClick={() => void start(undefined, true)}>샘플 열기</button>}
      </>
    )}
  </>;

  const recentList = <ul className={entryLayout ? undefined : "nav-list"}>{recent.map(({ id, name }) => (
    <li key={id}><a className={entryLayout ? undefined : "nav-item recent-link"} href={"/projects/" + id.slice(8)}>
      <FolderOpen size={17} aria-hidden="true" /> {name}
    </a></li>
  ))}</ul>;

  const backToZip = source === "figma" && !pending ? <button type="button" className={styles.back}
    disabled={!!status || importingFrame} onClick={() => chooseSource("zip")}>
    <ArrowLeft size={15} aria-hidden="true" /> ZIP으로 돌아가기
  </button> : undefined;

  if (entryLayout) return <EntryLayout mode={team ? "team-upload" : "personal"} backControl={backToZip}
    title={parent ? "프로젝트에 작업 가져오기" : team ? "팀 프로젝트 만들기" : "프로젝트 가져오기"}>
    <div className={`${styles.personalActions} ${upload.actions}`}>
      {controls}
    </div>
    {!team && <section className={styles.projects} aria-labelledby="personal-projects-title">
      <h2 id="personal-projects-title">최근 프로젝트</h2>
      {recentLoading ? <p role="status">프로젝트 목록을 불러오는 중이에요.</p> : recentError ?
        <div><p role="alert">{recentError}</p><button type="button" className="import-secondary" onClick={() => {
          setRecentError(""); setRecentLoading(true); setListAttempt((value) => value + 1);
        }}>목록 다시 불러오기</button></div> :
        recent.length > 0 ? <RecentProjects items={recent} account={account} onDelete={(id) => setRecent((items) => items.filter((item) => item.id !== id))} /> :
        <p>{account ? "이 계정에 저장한 프로젝트가 여기 표시돼요." : "이 브라우저에 저장된 프로젝트가 여기 표시돼요."}</p>}
      {account && !recentLoading && !recentError && <GuestProjectImport account={account} saved={recent} onImport={() => {
        setRecentLoading(true); setListAttempt((value) => value + 1);
      }} />}
    </section>}
  </EntryLayout>;

  return <main className="import-page">
    <header className="topbar"><div className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></div></header>
    <div className="import-content">
      {backToZip ?? <Link className="sample-link start-back" href={team ? "/teams" : "/"}>시작으로</Link>}
      <h1>{team ? "팀 프로젝트 만들기" : "프로젝트 가져오기"}</h1>
      {controls}
      {!!recent.length && <section className="recent-projects"><h2>최근 프로젝트</h2>{recentList}</section>}
    </div>
  </main>;
}

export function OpenProject({ id, account, resume }: { id: string; account?: string; resume?: boolean }) {
  const [record, setRecord] = useState<SavedProject | undefined>();
  const [reason, setReason] = useState("");
  useEffect(() => {
    let active = true;
    void readProjectRecord(`project:${id}` as ProjectId, account).then((value) => {
      if (!active) return;
      if (!value?.project.screens.length) {
        dismissHandoff("/projects/" + id);
        setReason(account ? "이 계정에서 프로젝트를 찾을 수 없어요. 최근 프로젝트 목록을 확인해 주세요." : "이 브라우저에서 프로젝트를 찾을 수 없습니다. ZIP을 다시 가져와 주세요.");
      } else setRecord(value);
    }, () => {
      if (active) {
        dismissHandoff("/projects/" + id);
        setReason(account ? "계정에서 프로젝트를 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요." : "저장된 프로젝트를 읽을 수 없습니다. 저장 권한을 확인하거나 ZIP을 다시 가져와 주세요.");
      }
    });
    return () => { active = false; };
  }, [id, account]);

  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    return <ProjectEntry account={account} reason="프로젝트 주소가 올바르지 않습니다. 최근 프로젝트를 열거나 ZIP을 다시 가져와 주세요." />;
  }
  if (reason) return <main className={styles.surface}><div className={styles.mode}><div className={styles.modeContent}>
    <h1>프로젝트를 열 수 없어요</h1><p role="alert">{reason}</p>
    <Link className={styles.back} href="/projects">나의 저장소</Link>
  </div></div></main>;
  if (!record) return <ProjectWait message="저장된 프로젝트를 여는 중이에요" />;
  return <Workspace key={record.project.id} record={record} account={account} resume={resume} />;
}
