"use client";

import type { ReactNode } from "react";
import { useId, useRef, useState } from "react";
import { StitchStudioToolbar } from "../stitch-templates";

export function useStudioPanels() {
  const [left,setLeft] = useState<boolean>();
  const [right,setRight] = useState<boolean>();
  const isDesktop = () => window.matchMedia("(min-width:1024px)").matches;
  return {
    left,right,
    toggleLeft:()=>setLeft((open)=>!(open ?? isDesktop())),
    toggleRight:()=>setRight((open)=>!(open ?? isDesktop())),
    openRight:()=>setRight(true),
  };
}

export const StudioToolbar = StitchStudioToolbar;

export function StudioTabs({ value, select }: { value:"review"|"ai"; select:(tab:"review"|"ai")=>void }) {
  return <div role="tablist" aria-label="우측 검토 패널 탭" className="stitch-studio-tabs">
    {(["review","ai"] as const).map((tab)=><button type="button" key={tab} role="tab" aria-selected={tab===value}
      onClick={()=>select(tab)}>{tab==="review"?"검토":"AI 상담"}</button>)}
  </div>;
}

export function useExportDialog({ title, format, children, download, disabled = false }: {
  title:string; format:string; children:ReactNode; download:()=>void; disabled?:boolean;
}) {
  const label = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  return {
    open:()=>dialog.current?.showModal(),
    view:<dialog ref={dialog} aria-labelledby={label} className="stitch-export-dialog">
      <div className="flex items-center justify-between gap-gutter-md">
        <h2 id={label} className="text-headline-md">{title}</h2>
        <button type="button" className="button secondary" aria-label="닫기" onClick={()=>dialog.current?.close()}>×</button>
      </div>
      <div className="rounded bg-light-surface-container p-2 text-center font-label text-label-md">{format}</div>
      <div className="border border-light-outline-variant bg-light-surface-container-low rounded-md p-4 text-body-md">{children}</div>
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" className="button secondary" onClick={()=>dialog.current?.close()}>취소</button>
        <button type="button" className="button primary" disabled={disabled} onClick={()=>{download();dialog.current?.close();}} >다운로드</button>
      </div>
    </dialog>,
  };
}
