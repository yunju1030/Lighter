"use client";

import { useEffect, useRef, useState } from "react";
import { copyLimit, type CopyAnswer, type CopyPatch, type CopyTarget } from "../lib/copy-suggestion";

import { requestCopySuggestion } from "../lib/request-copy-suggestion";

export function CopyControls({ target, context, comparing, onCompare, edit }: {
  target: CopyTarget;
  context: string;
  comparing: boolean;
  onCompare: (patch: CopyPatch | null) => void;
  edit: { busy: boolean; saved: boolean; pending: boolean; apply: () => void };
}) {
  const [instruction, setInstruction] = useState("");
  const [kind, setKind] = useState<"copy" | "flow">("copy");
  const [draft, setDraft] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ target: CopyTarget; answer: CopyAnswer } | null>(null);
  const answer = proposal?.answer;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);

  const canCompare = target.location?.versionId === target.versionId && target.location.fileId === target.fileId;
  const hasChanges = !!draft?.trim() && draft.trim() !== target.before;

  async function requestSuggestion() {
    if (activeRequest.current || edit.busy) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestCopySuggestion({
        kind, current: target.before, context, instruction, draft: kind === "copy" ? draft ?? "" : "",
      }, controller.signal);
      if (controller.signal.aborted) return;
      setProposal({ target, answer: result });
      if (result.kind === "copy") {
        onCompare(null);
        setDraft(result.text);
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "AI 제안을 받지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="copy-controls">
      {edit.saved && <strong role="status">작업 사본에 저장됨</strong>}
      <form onSubmit={(event) => { event.preventDefault(); void requestSuggestion(); }}>
        <label>
          요청 유형
          <select value={kind} disabled={busy || edit.busy} onChange={(event) => {
            setKind(event.target.value === "flow" ? "flow" : "copy");
            setProposal(null);
            onCompare(null);
          }}>
            <option value="copy">문구 제안</option>
            <option value="flow">동선 개선 방향</option>
          </select>
        </label>
        <label>
          요청 내용
          <textarea value={instruction} rows={2} maxLength={800}
            onChange={(event) => setInstruction(event.target.value)} />
        </label>
        <button type="submit" className="import-primary" disabled={busy || edit.busy}>
          {busy ? "제안 요청 중…" : answer || message ? "AI에게 다시 요청" : kind === "copy" ? "AI 문구 제안" : "AI 동선 제안"}
        </button>
      </form>
      {message && <p role="alert">{message}</p>}
      {answer && <div className="copy-answer">
        {answer.kind === "flow" && <p><strong>동선 개선 방향</strong><br />{answer.text}</p>}
        {answer.kind === "copy" && <p><strong>AI 제안</strong><br />{answer.text}</p>}
        <p>{answer.reason}</p>
      </div>}
      {edit.pending && <small role="status">수정안 미리보기 준비 중…</small>}
      {comparing && <small>수정안 미리보기 중입니다. 이 프레임에서 다른 요소를 고르려면 원본으로 돌아가세요.</small>}
      {kind === "copy" && (
        <>
          {draft === null && canCompare && <button type="button" className="import-secondary" disabled={edit.busy}
            onClick={() => setDraft(target.before.slice(0, copyLimit))}>직접 문구 다듬기</button>}
          {draft !== null && <label>
            수정안 문구
            <textarea rows={2} disabled={edit.busy} value={draft} maxLength={copyLimit} onChange={(event) => {
              onCompare(null);
              setDraft(event.target.value);
            }} />
          </label>}
          {draft !== null && canCompare && (
            <div className="preview-mode" role="group" aria-label="문구 전후 미리보기">
              <button type="button" aria-pressed={!comparing} disabled={edit.busy} onClick={() => onCompare(null)}>원본</button>
              <button type="button" aria-pressed={comparing} disabled={!hasChanges || edit.busy || edit.pending || comparing}
                onClick={() => { if (draft && hasChanges) onCompare({ target: proposal?.target ?? target, text: draft }); }}>수정안</button>
            </div>
          )}
          {comparing && (
            <button type="button" className="import-primary" disabled={edit.busy || busy}
              onClick={edit.apply}>작업 사본에 적용</button>
          )}
          {!canCompare && <small>정확한 소스 위치를 확인할 수 없어 수정안 미리보기를 만들 수 없습니다.</small>}
        </>
      )}
    </div>
  );
}
