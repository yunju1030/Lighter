"use client";

import { Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { cloudUpload } from "../account";
import { projectStudioHref } from "../editor/routes";
import { openSite, readPage, type SiteBundle } from "./archive";
import { inspectPage } from "./inspection";
import { saveNewWork } from "./storage";
import { AnalysisScreen } from "../analysis-screen";
import { createPreview } from "./preview";

export function WebsiteUpload({ projectId, online, storageReady, onImage }: { projectId: string; online: boolean; storageReady: boolean; onImage: () => void }) {
  const router = useRouter();
  const [bundle, setBundle] = useState<SiteBundle>();
  const [entry, setEntry] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving,setSaving] = useState(false);
  const [saved,setSaved] = useState(false);
  const [analysisPreview,setAnalysisPreview] = useState<string>();
  const source = useRef<File | undefined>(undefined);
  const requestKey = useRef("");

  async function open(file: File | undefined) {
    setBundle(undefined);
    setEntry("");
    setError("");
    source.current = file;
    requestKey.current = "";
    if (!file) return;
    setBusy(true);
    try {
      const site = await openSite(file);
      setBundle(site);
      setEntry(site.pages[0]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "파일을 읽을 수 없어요.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bundle || !entry || busy || online && (!storageReady || !source.current)) return;
    setError("");
    setBusy(true);
    setSaving(true);
    try {
      const page = readPage(bundle, entry);
      const inspection = inspectPage(page);
      // 규칙 검사 범위 밖(스크립트·템플릿)이어도 계정 프로젝트에서는 AI 검토로 계속 진행
      if (inspection.limitation && !online) throw new Error(inspection.limitation + " 로그인한 계정 프로젝트에서는 AI 검토로 확인할 수 있어요.");
      setAnalysisPreview(createPreview(page,bundle,entry,undefined,[]).html);
      requestKey.current ||= crypto.randomUUID();
      const id = requestKey.current;
      const result = online ? await cloudUpload(projectId,id,source.current!,entry) :
        await saveNewWork({ ...bundle, id, projectId, entry, applied: {}, created: new Date().toISOString() }).then(() => ({ id }));
      setSaved(true);
      router.push(projectStudioHref(projectId,result.id,"html"));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "검사 작업을 만들 수 없어요.");
      setBusy(false);
      setSaving(false);
    }
  }

  return <form className="upload-form" onSubmit={submit}>
    {saving && <AnalysisScreen name={source.current?.name ?? entry} saving
      preview={analysisPreview && <iframe title="분석한 웹사이트 미리보기" srcDoc={analysisPreview} sandbox="" referrerPolicy="no-referrer" />} />}
    <p>HTML 파일 하나 또는 HTML·CSS·이미지가 들어 있는 정적 ZIP을 올려 주세요. {online ? "계정의 비공개 저장소에 저장합니다." : "이 브라우저에 저장합니다."}</p>
    {online && !storageReady && <p role="status">비공개 파일 저장소 설정이 필요해요.</p>}
    <div className="upload-area">
      <Upload size={24} aria-hidden="true" />
      <label htmlFor="website-file">검사할 웹사이트 파일</label>
      <input id="website-file" type="file" accept=".html,.htm,.zip" disabled={busy}
        onChange={(event) => void open(event.target.files?.[0])} />
      <small>최대 20MB · HTML은 UTF-8 지원</small>
    </div>
    {bundle && <div className="entry-field">
      {bundle.pages.length === 1 ? <p>진입 페이지 <strong className="mono">{entry}</strong></p> : <>
        <label htmlFor="website-entry">진입 페이지</label>
        <select id="website-entry" value={entry} disabled={busy} onChange={(event) => { setEntry(event.target.value); setError(""); }}>
          {bundle.pages.map((path) => <option key={path}>{path}</option>)}
        </select>
      </>}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="upload-actions">
      <button type="submit" className="button primary" disabled={!bundle || busy || online && !storageReady}>{saved ? "검사 및 저장 완료" : saving ? "검사 결과 저장 중…" : busy ? "파일 확인 중…" : error && bundle ? "다시 시도" : "검사 시작하기"}</button>
      <a className="button secondary" href="/samples/afternoon-shop.zip" download><Download size={17} />샘플 ZIP 다운로드</a>
      <a className="button secondary" href="/samples/moon-stationery.zip" download><Download size={17} />달빛문구 샘플 ZIP</a>
    </div>
    <div className="upload-alternative"><small>서버에서 화면이 생성되거나 프레임워크 빌드가 필요한 경우</small>
      <button type="button" className="text-button" onClick={onImage}>이미지 검사로 이동</button></div>
  </form>;
}

