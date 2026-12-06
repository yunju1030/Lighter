"use client";

import Link from "next/link";
import { ArrowRight, ChevronRight, Link2, LoaderCircle, Mail } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { loginHref, type LoginMethods } from "../lib/auth-return";
import { GoogleSignInButton, loginAvailabilityNote } from "./google-sign-in";
import styles from "./figma-import.module.css";

type Frame = { id: string; name: string; path: string };

class LoginRequired extends Error {
  constructor(message: string, readonly methods: LoginMethods) { super(message); }
}

function FigmaMark() {
  return <span className={styles.mark} aria-hidden="true"><svg width="16" height="24" viewBox="0 0 20 30">
    <path fill="#F24E1E" d="M5 0h5v10H5A5 5 0 0 1 5 0Z" />
    <path fill="#FF7262" d="M10 0h5a5 5 0 0 1 0 10h-5Z" />
    <path fill="#A259FF" d="M5 10h5v10H5a5 5 0 0 1 0-10Z" />
    <circle fill="#1ABCFE" cx="15" cy="15" r="5" />
    <path fill="#0ACF83" d="M5 20h5v5a5 5 0 1 1-5-5Z" />
  </svg></span>;
}

export function FigmaImportButton({ ref, disabled, onClick }: {
  ref: Ref<HTMLButtonElement>; disabled: boolean; onClick: () => void;
}) {
  return <button ref={ref} type="button" className={styles.launch} disabled={disabled} onClick={onClick} aria-label="Figma에서 가져오기">
    <FigmaMark /><span className={styles.launchText}><strong>Figma에서 가져오기</strong><small>파일 링크로 프레임 선택</small></span>
    <ChevronRight size={17} aria-hidden="true" className={styles.forward} />
  </button>;
}

export async function figmaCall(input: Record<string, unknown>, signal = AbortSignal.timeout(95_000)) {
  const response = await fetch("/api/figma", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401 && payload?.loginMethods) throw new LoginRequired(payload.error, payload.loginMethods);
    throw new Error(payload?.error ?? "Figma 요청을 완료하지 못했어요.");
  }
  return response;
}

export function FigmaImport({ next, team, processing, onImporting, focusHeading, onBeforeImport, onImport }: {
  next: string; team?: string; processing: string; onImporting: (importing: boolean) => void;
  focusHeading: boolean; onBeforeImport: () => boolean; onImport: (file: File) => Promise<void>;
}) {
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean }>();
  const [link, setLink] = useState("");
  const [frames, setFrames] = useState<Frame[]>([]);
  const [node, setNode] = useState("");
  const [version, setVersion] = useState<string>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loginMethods, setLoginMethods] = useState<LoginMethods>();
  const availabilityNote = loginMethods && loginAvailabilityNote(loginMethods);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<AbortController | null>(null);
  const activity = processing || busy;
  useEffect(() => () => operation.current?.abort(), []);

  useEffect(() => {
    if (focusHeading) heading.current?.focus({ preventScroll: true });
  }, [focusHeading]);

  useEffect(() => {
    const controller = new AbortController();
    void figmaCall({ action: "status", team }, controller.signal).then((response) => response.json()).then(setStatus).catch((reason) => {
      if (controller.signal.aborted) return;
      if (reason instanceof LoginRequired) setLoginMethods(reason.methods);
      else setError(reason.message);
    });
    return () => controller.abort();
  }, [team, statusAttempt]);

  async function run(label: string, action: (signal: AbortSignal) => Promise<void>, importing = false) {
    if (importing && !onBeforeImport()) return;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(label);
    if (importing) onImporting(true);
    setError("");
    try { await action(AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)])); }
    catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "다시 시도해 주세요.");
    } finally {
      if (operation.current === controller && !controller.signal.aborted) {
        operation.current = null;
        setBusy("");
        if (importing) onImporting(false);
      }
    }
  }

  function list(event: FormEvent) {
    event.preventDefault();
    setFrames([]);
    setNode("");
    void run("프레임 목록 불러오는 중", async (signal) => {
      const response = await figmaCall({ action: "list", link, team }, signal);
      const data = await response.json();
      setFrames(data.frames);
      setVersion(data.version);
      setNode(data.preferred ?? data.frames[0]?.id ?? "");
      if (!data.frames.length) setError("파일에서 가져올 수 있는 프레임을 찾지 못했어요.");
    });
  }

  return <section className={styles.panel} aria-labelledby="figma-import-heading">
    <header className={styles.header}>
      <FigmaMark /><h2 id="figma-import-heading" tabIndex={-1} ref={heading}>Figma에서 가져오기</h2>
    </header>
    <div className={styles.body}>
      {loginMethods && <>
        <p>Lighter에 로그인하면 Figma 계정을 연결해 프레임을 가져올 수 있어요.</p>
        <div className={styles.authActions}>
          <GoogleSignInButton className={styles.secondary} available={loginMethods.google} busy={!!activity}
            next={next} onBusy={(waiting) => setBusy(waiting ? "Google 로그인 중" : "")} onError={setError}
            description={availabilityNote ? "figma-login-availability" : undefined} />
          {loginMethods.email && !activity
            ? <Link className={styles.primary} href={loginHref(next)}><Mail size={17} aria-hidden="true" /> Lighter 계정으로 로그인</Link>
            : <button type="button" className={styles.primary} disabled aria-describedby={availabilityNote ? "figma-login-availability" : undefined}>
                <Mail size={17} aria-hidden="true" /> Lighter 계정으로 로그인
              </button>}
        </div>
        {availabilityNote && <p className={styles.availability} id="figma-login-availability">{availabilityNote}</p>}
      </>}
      {!status && !loginMethods && !error && <p role="status" className={styles.activity}><LoaderCircle size={16} aria-hidden="true" /> Figma 연결 확인 중</p>}
      {status && !status.configured && <p>현재 이 환경에서는 Figma 계정을 연결할 수 없어요. ZIP 파일로 프로젝트를 가져올 수 있어요.</p>}
      {status?.configured && !status.connected && <>
        <p>파일을 읽으려면 Figma 계정을 별도로 연결해 주세요.</p>
        <button type="button" className={styles.primary} disabled={!!activity} onClick={() => void run("Figma 연결 중", async (signal) => {
          const { url } = await (await figmaCall({ action: "connect", next, team }, signal)).json();
          signal.throwIfAborted();
          window.location.assign(url);
        })}>Figma 계정 연결 <ArrowRight size={15} aria-hidden="true" /></button>
      </>}
      {status?.connected && <>
        <form className={styles.form} onSubmit={list}>
          <label htmlFor="figma-import-link">파일 또는 프레임 링크</label>
          <div className={styles.row}><div className={styles.linkField}><Link2 size={16} aria-hidden="true" />
            <input id="figma-import-link" type="url" required value={link} maxLength={2048} autoComplete="off" spellCheck={false} onChange={(event) => {
              setLink(event.target.value); setFrames([]); setNode(""); setError("");
            }} disabled={!!activity} placeholder="https://www.figma.com/design/…" /></div>
          <button className={styles.secondary} disabled={!!activity || !link.trim()}>프레임 목록 불러오기</button></div>
        </form>
        {!!frames.length && <div className={styles.form}>
          <label htmlFor="figma-import-frame">검토할 프레임</label>
          <div className={styles.row}><select id="figma-import-frame" value={node} disabled={!!activity} onChange={(event) => setNode(event.target.value)}>
            {frames.map((frame) => <option key={frame.id} value={frame.id}>{frame.path ? frame.path + " / " : ""}{frame.name}</option>)}
          </select>
          <button type="button" className={styles.primary} disabled={!node || !!activity} onClick={() => void run("프레임 가져오기 및 분석 중", async (signal) => {
            const response = await figmaCall({ action: "import", link, node, version, team }, signal);
            const encoded = response.headers.get("X-Lighter-Frame");
            const name = encoded ? decodeURIComponent(encoded).replace(/[<>:"/\\|?*\p{Cc}]/gu, "_").slice(0, 100) : "Figma";
            const blob = await response.blob();
            signal.throwIfAborted();
            await onImport(new File([blob], (name || "Figma") + ".zip", { type: "application/zip" }));
          }, true)}>프레임 가져오기 및 분석 <ArrowRight size={15} aria-hidden="true" /></button></div>
        </div>}
      </>}
      {activity && <p className={styles.activity} role="status"><LoaderCircle size={16} aria-hidden="true" /> {activity}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {error && !status && !loginMethods && <button className={styles.secondary} type="button" onClick={() => {
        setError(""); setStatusAttempt((value) => value + 1);
      }}>연결 다시 확인하기</button>}
    </div>
    {status?.connected && <footer className={styles.footer}><span>Figma 계정 연결됨</span>
      <button type="button" disabled={!!activity} onClick={() => void run("연결 해제 중", async (signal) => {
        await figmaCall({ action: "disconnect" }, signal);
        setStatus({ configured: true, connected: false });
        setNode(""); setFrames([]);
      })}>Figma 연결 해제</button>
    </footer>}
  </section>;
}
