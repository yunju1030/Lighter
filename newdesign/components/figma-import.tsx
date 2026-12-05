"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { loginHref } from "../lib/auth-return";
import styles from "../app/auth/auth.module.css";

type Frame = { id: string; name: string; path: string };

export async function figmaCall(input: Record<string, unknown>, signal = AbortSignal.timeout(95_000)) {
  const response = await fetch("/api/figma", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error ?? "Figma 요청을 완료하지 못했어요.");
  }
  return response;
}

export function FigmaImport({ next, team, accept }: { next: string; team?: string; accept: (file: File) => Promise<void> }) {
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean }>();
  const [link, setLink] = useState("");
  const [frames, setFrames] = useState<Frame[]>([]);
  const [node, setNode] = useState("");
  const [version, setVersion] = useState<string>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loggedOut, setLoggedOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void figmaCall({ action: "status", team }, controller.signal).then((response) => response.json()).then(setStatus).catch((reason) => {
      if (controller.signal.aborted) return;
      if (reason.message === "Lighter 계정에 로그인해 주세요.") setLoggedOut(true);
      else setError(reason.message);
    });
    return () => controller.abort();
  }, [team]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "다시 시도해 주세요."); }
    finally { setBusy(""); }
  }

  function list(event: FormEvent) {
    event.preventDefault();
    setFrames([]);
    setNode("");
    void run("프레임 목록 불러오는 중", async () => {
      const response = await figmaCall({ action: "list", link, team });
      const data = await response.json();
      setFrames(data.frames);
      setVersion(data.version);
      setNode(data.preferred ?? data.frames[0]?.id ?? "");
      if (!data.frames.length) setError("파일에서 가져올 수 있는 프레임을 찾지 못했어요.");
    });
  }

  return <section className={styles.card} aria-label="Figma 가져오기">
    <h2>Figma에서 가져오기</h2>
    {loggedOut && <Link className="import-primary" href={loginHref(next)}>Lighter에 로그인</Link>}
    {!status && !loggedOut && !error && <p role="status">Figma 연결 확인 중</p>}
    {status && !status.configured && <p>이 환경에 Figma 앱과 HTTPS 콜백을 설정하면 연결할 수 있어요.</p>}
    {status?.configured && !status.connected && <>
      <p>파일을 읽으려면 Figma 계정을 별도로 연결해 주세요.</p>
      <button type="button" disabled={!!busy} onClick={() => void run("Figma 연결 중", async () => {
        const { url } = await (await figmaCall({ action: "connect", next, team })).json();
        window.location.assign(url);
      })}>Figma 계정 연결</button>
    </>}
    {status?.connected && <>
      <form onSubmit={list}>
        <label>Figma 파일 또는 프레임 링크<input type="url" required value={link} maxLength={2048} onChange={(event) => {
          setLink(event.target.value); setFrames([]); setNode(""); setError("");
        }} disabled={!!busy} placeholder="https://www.figma.com/design/…" /></label>
        <button disabled={!!busy}>프레임 목록 불러오기</button>
      </form>
      {!!frames.length && <>
        <label>검토할 프레임<select value={node} disabled={!!busy} onChange={(event) => setNode(event.target.value)}>
          {frames.map((frame) => <option key={frame.id} value={frame.id}>{frame.path ? frame.path + " / " : ""}{frame.name}</option>)}
        </select></label>
        <button type="button" disabled={!node || !!busy} onClick={() => void run("프레임 가져오기 및 분석 중", async () => {
          const response = await figmaCall({ action: "import", link, node, version, team });
          const encoded = response.headers.get("X-Lighter-Frame");
          const name = encoded ? decodeURIComponent(encoded).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 100) : "Figma";
          await accept(new File([await response.blob()], (name || "Figma") + ".zip", { type: "application/zip" }));
        })}>프레임 가져오기 및 분석</button>
      </>}
      <button type="button" disabled={!!busy} onClick={() => void run("연결 해제 중", async () => {
        await figmaCall({ action: "disconnect" });
        setStatus({ configured: true, connected: false });
        setNode(""); setFrames([]);
      })}>Figma 연결 해제</button>
    </>}
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
