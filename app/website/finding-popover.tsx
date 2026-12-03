"use client";

import { ChevronRight, ExternalLink, Undo2, X } from "lucide-react";

export type PopoverLink = { label: string; url: string };
export type PopoverInfo = {
  key: string; severity: "red" | "yellow"; source: string; title: string;
  reason: string; impact?: string; links: PopoverLink[]; note?: string;
  canFix: boolean; applied: boolean;
};

// 마커를 누르면 뜨는 근거 팝업 (위험도 배지 · 유형 · 탐지 사유 · 법 조항 · 소비자 영향 · 수정 방안 보기)
export function FindingPopover({ info, showFix, undo, close, undoDisabled }: {
  info: PopoverInfo; showFix: () => void; undo: () => void; close: () => void; undoDisabled?: boolean;
}) {
  return <section className="finding-popover" role="dialog" aria-label={info.title + " 근거"}>
    <header>
      <span className={"risk-badge " + info.severity}>{info.severity === "red" ? "고위험" : "확인 필요"}</span>
      <small>{info.source}</small>
      <button type="button" className="popover-close" aria-label="닫기" onClick={close}><X size={20} /></button>
    </header>
    <h3>{info.title}</h3>
    <p><b>탐지 사유</b> {info.reason}</p>
    {info.links.map((link) => <a key={link.url + link.label} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}<ExternalLink size={14} aria-hidden="true" /></a>)}
    {info.impact && <p><b>소비자 영향</b> {info.impact}</p>}
    {info.note && <p className="muted">{info.note}</p>}
    {info.applied
      ? <div className="popover-actions"><span className="applied">수정안 적용됨</span>
          <button type="button" className="button secondary" disabled={undoDisabled} onClick={undo}><Undo2 size={16} />실행 취소</button></div>
      : info.canFix
        ? <button type="button" className="button primary popover-fix" onClick={showFix}>수정 방안 보기 <ChevronRight size={18} /></button>
        : <p className="muted">이 항목은 화면 요소 하나로 바로 고칠 수 없어요. 오른쪽 패널의 개선안을 참고해 주세요.</p>}
  </section>;
}

// 수정 전후 비교 → 적용
export function CompareDialog({ title, before, after, codeBefore, codeAfter, change, apply, close, applyDisabled }: {
  title: string; before: string; after: string; codeBefore?: string; codeAfter?: string; change: string;
  apply: () => void; close: () => void; applyDisabled?: boolean;
}) {
  return <div className="compare-backdrop" role="presentation" onClick={close}>
    <section className="compare-dialog" role="dialog" aria-modal="true" aria-label={title + " 수정 전후 비교"} onClick={(event) => event.stopPropagation()}>
      <header><div><small>수정안 미리보기</small><h2>{title}</h2></div>
        <button type="button" className="popover-close" aria-label="닫기" onClick={close}><X size={20} /></button></header>
      <p className="compare-change">{change}</p>
      <div className="compare-panes">
        <figure><figcaption>수정 전</figcaption><iframe title="수정 전 화면" sandbox="" referrerPolicy="no-referrer" srcDoc={before} /></figure>
        <figure className="after"><figcaption>수정 후</figcaption><iframe title="수정 후 화면" sandbox="" referrerPolicy="no-referrer" srcDoc={after} /></figure>
      </div>
      {(codeBefore || codeAfter) && <div className="compare-code">
        {codeBefore && <pre className="code-old">{"− " + codeBefore}</pre>}
        {codeAfter && <pre className="code-new">{"+ " + codeAfter}</pre>}
      </div>}
      <footer>
        <button type="button" className="button secondary" onClick={close}>닫기</button>
        <button type="button" className="button primary" disabled={applyDisabled} onClick={apply}>수정 적용</button>
      </footer>
    </section>
  </div>;
}
