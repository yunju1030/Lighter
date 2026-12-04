"use client";

import { useState } from "react";
import type { ReviewRevision } from "../lib/review-revision";

export type ReviewComparison = { revision: ReviewRevision; before: string; after: string };

export function ReviewRevisionPreview({ comparison, pinned, editing, apply, applyBlock, review }: {
  comparison: ReviewComparison; pinned: boolean; editing: boolean; apply: () => void; applyBlock?: string; review: () => void;
}) {
  const [original, showOriginal] = useState(false);
  const { revision, before, after } = comparison;
  return <>
    {pinned && <div className="preview-mode" role="group" aria-label="수정안 비교">
      <button type="button" aria-pressed={original} onClick={() => showOriginal(true)}>원본</button>
      <button type="button" aria-pressed={!original} onClick={() => showOriginal(false)}>수정안</button>
    </div>}
    <iframe className="review-revision-preview" title={original && pinned ? "원본 화면 조각" : "수정안 화면 조각"}
      sandbox="" referrerPolicy="no-referrer" tabIndex={-1} srcDoc={original && pinned ? before : after} />
    <small>동작 미검증</small>
    {pinned && <>
      <p>{revision.reason}</p>
      <details>
        <summary>코드 변경 보기</summary>
        {revision.edits.map((edit) => <div className="review-revision-diff" key={`${edit.fileId}:${edit.startLine}`}>
          <strong>{edit.path}:{edit.startLine}</strong>
          <pre className="review-revision-before">{edit.before.split("\n").map((line) => "- " + line).join("\n")}</pre>
          {edit.after && <pre className="review-revision-after">{edit.after.split("\n").map((line) => "+ " + line).join("\n")}</pre>}
        </div>)}
      </details>
      {applyBlock && <small role="status">{applyBlock}</small>}
      <div className="review-revision-actions">
        <button type="button" className="import-secondary" onClick={review}>검토 근거</button>
        <button type="button" className="import-primary" disabled={editing || !!applyBlock} onClick={apply}>적용</button>
      </div>
    </>}
  </>;
}
