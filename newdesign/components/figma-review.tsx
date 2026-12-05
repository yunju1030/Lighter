"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { FigmaReview } from "../lib/figma-review";
import type { SavedProject } from "../lib/import-project";
import { figmaCall } from "./figma-import";
import { ReviewMarker, usePersonalReview } from "./personal-review";
import styles from "./figma-review.module.css";

const FindingSelection = createContext({ selected: 0, pick: (_index: number) => {} });

export function FigmaFindings({ children }: { children: ReactNode }) {
  const [selected, pick] = useState(0);
  return <FindingSelection.Provider value={{ selected, pick }}>{children}</FindingSelection.Provider>;
}

export function FigmaFrame({ record, activate }: { record: SavedProject; activate: () => void }) {
  const personal = usePersonalReview();
  const { selected, pick } = useContext(FindingSelection);
  const [url, setUrl] = useState("");
  const file = record.project.files.find(({ path }) => path === "figma-frame.png");
  const version = record.project.versions.find(({ id }) => id === file?.originalVersionId);
  const image = version && record.blobs[version.bytesRef];
  useEffect(() => {
    if (!image) return;
    const asset = URL.createObjectURL(image);
    setUrl(asset);
    return () => URL.revokeObjectURL(asset);
  }, [image]);
  const review = record.project.figma!;
  if (!image) return <p role="alert">저장된 Figma 프레임 이미지를 찾지 못했어요.</p>;
  return <div className={styles.frame}>
    {url && <img src={url} alt={review.name} draggable={false} />}
    {url && personal ? personal.findings.map((item) => {
      const position = review.findings[Number(item.id.slice("figma:".length))];
      return position && <ReviewMarker key={item.id} item={item} x={position.x * 100 + "%"} y={position.y * 100 + "%"}
        selected={personal.selected?.id === item.id} pick={() => { activate(); personal.pick(item); }} />;
    }) : url && review.findings.map((finding, index) => <button key={index} type="button"
      className={styles.marker + " nodrag nopan"} style={{ left: finding.x * 100 + "%", top: finding.y * 100 + "%" }}
      aria-label={`지적 ${index + 1} ${finding.title}`} aria-pressed={index === selected}
      onClick={(event) => { event.stopPropagation(); activate(); pick(index); }}>{index + 1}</button>)}
  </div>;
}

export function FigmaReviewPanel({ review, teamId }: { review: FigmaReview; teamId?: string }) {
  const { selected, pick } = useContext(FindingSelection);
  const finding = review.findings[selected];
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<{ proof: string; anchored: boolean; message: string; index: number }>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const validPreview = preview?.index === selected && preview.message === message ? preview : undefined;

  async function comment(send: boolean) {
    setNotice("");
    setBusy(true);
    try {
      const response = await figmaCall({ action: send ? "comment-send" : "comment-preview", team: teamId,
        link: review.url, message, evidence: finding?.evidence, ...(send ? { confirm: true, proof: validPreview?.proof } : {}) });
      if (send) { setNotice("Figma 원본에 댓글을 보냈어요."); setPreview(undefined); setMessage(""); }
      else setPreview({ ...await response.json(), message, index: selected });
    } catch (error) { setNotice(error instanceof Error ? error.message : "댓글을 처리하지 못했어요."); }
    finally { setBusy(false); }
  }

  return <section className={styles.review} aria-label="Figma 검토 결과">
    <h2>Figma 검토 결과</h2>
    <a href={review.url} target="_blank" rel="noreferrer">Figma 원본 프레임 열기</a>
    <p>저장된 프레임 스냅샷을 검토합니다. 명시적으로 전송한 댓글만 Figma 원본에 추가돼요.</p>
    {review.status === "unavailable" ? <p role="status">프레임은 저장됐지만 분석 서비스 결과를 받지 못했어요. 분석 설정을 확인하고 다시 가져와 주세요.</p>
      : !review.findings.length && <p>이 프레임에서 표시할 지적을 찾지 못했어요.</p>}
    {!!review.findings.length && <ol className={styles.findings}>{review.findings.map((item, index) => <li key={index}>
      <button type="button" aria-pressed={index === selected} onClick={() => pick(index)}>{index + 1}. {item.title}</button>
    </li>)}</ol>}
    {finding && <div className={styles.detail}>
      <h3>{finding.title}</h3><blockquote>{finding.evidence}</blockquote>
      <p>{finding.reason}</p><p>{finding.verification}</p><p>{finding.improvement}</p>
    </div>}
    <label>Figma에 보낼 검토 의견
      <textarea rows={3} value={message} maxLength={2000} disabled={busy} onChange={(event) => setMessage(event.target.value)} />
    </label>
    <button className="import-secondary" type="button" disabled={busy || !message.trim()} onClick={() => void comment(false)}>Figma 댓글 미리보기</button>
    {validPreview && <div className={styles.detail}>
      <p>{validPreview.anchored ? "선택한 지적 위치에 댓글을 추가합니다." : "프레임에 위치 표시 없이 댓글을 추가합니다."}</p>
      <blockquote>{message.trim()}</blockquote>
      <button className="import-primary" type="button" disabled={busy} onClick={() => void comment(true)}>Figma에 댓글 전송</button>
    </div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
