"use client";

import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { StitchAnalysis } from "./stitch-templates";

export function AnalysisScreen({ name, preview, saving = false }: { name:string; preview?:ReactNode; saving?:boolean }) {
  return createPortal(<div className="stitch stitch-analysis-overlay" role="status" aria-live="polite">
    <header className="h-14 bg-light-surface border-b border-light-outline-variant px-4 md:px-8 flex items-center gap-gutter-sm">
      <span className="material-symbols-outlined text-light-primary" aria-hidden="true">search_insights</span>
      <strong className="text-title-md">LIGHTER</strong>
    </header>
    <StitchAnalysis name={name} preview={preview} steps={["원본 가져오기", "화면과 요소 검사", "결과 저장"].map((label,index)=>{
      const active = saving ? 2 : 1;
      return <li key={label} className="flex items-center gap-gutter-sm py-2.5 px-3 border border-light-outline-variant rounded bg-light-surface text-body-md">
        <span className="material-symbols-outlined text-light-primary" aria-hidden="true">{index < active ? "check_circle" : index === active ? "pending" : "radio_button_unchecked"}</span>
        <span>{label}</span><span className="ml-auto text-label-sm text-light-on-surface-variant">{index < active ? "완료" : index === active ? "진행 중" : "대기 중"}</span>
      </li>;
    })}/>
  </div>,document.body);
}
