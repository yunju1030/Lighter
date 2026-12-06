"use client";

import { CheckCheck, CircleAlert, FileStack, GitFork, LayoutGrid, LoaderCircle, ScanLine, ScanSearch } from "lucide-react";
import type { ReactNode } from "react";

export function inspectionStatusLabel(state: "running" | "done" | "failed" | undefined, limited: boolean) {
  if (state === "done") return limited ? "직접 살펴볼 점이 있어요" : "검사 완료";
  if (state === "running") return "검사 중";
  if (state === "failed") return "검사를 마치지 못했어요";
  return "검사 전";
}

export function StudioInspectionStatus({ state, limited, warnings, cautions, open }: {
  state?: "running" | "done" | "failed"; limited: boolean; warnings: number; cautions: number; open: () => void;
}) {
  const done = state === "done";
  const label = inspectionStatusLabel(state, limited);
  const Icon = done ? limited ? CircleAlert : CheckCheck : state === "running" ? LoaderCircle : ScanSearch;
  return <button type="button" className="studio-status" onClick={open}
    title="프로젝트 전체 검사 결과 열기" aria-label={`프로젝트 전체 검사 결과 열기 · ${label}${done ? ` · 경고 ${warnings} · 주의 ${cautions}` : ""}`}>
    <span className="studio-status-summary" aria-live="polite" data-state={limited && done ? "limited" : state}>
      <Icon size={15} aria-hidden="true" /><strong>{label}</strong>
    </span>
    {done && <span className="studio-status-counts">
      <span className={warnings ? "studio-warning" : "studio-visually-hidden"}>경고 {warnings}</span>
      <span className={cautions ? "studio-caution" : "studio-visually-hidden"}>주의 {cautions}</span>
    </span>}
  </button>;
}

export function StudioToolbar({ title, scope, frameCount, summary, arrange, inspect, inspecting, children }: {
  title: string; scope?: string; frameCount: number; summary: () => void; arrange?: () => void;
  inspect?: () => void; inspecting: boolean; children?: ReactNode;
}) {
  return <header className="canvas-header studio-toolbar">
    <div className="studio-canvas-heading">
      <div className="canvas-kicker"><FileStack size={14} aria-hidden="true" />
        <span title={scope}>{scope || "전체 페이지"}</span><span className="studio-frame-count">화면 {frameCount}개</span>
      </div>
      <h1 title={title}>{title}</h1>
    </div>
    <div className="canvas-actions">
      <div className="studio-tool-group" role="group" aria-label="캔버스 보기">
        <button type="button" className="studio-tool" aria-label="동선 요약" title="동선 요약" onClick={summary}>
          <GitFork size={15} aria-hidden="true" /><span>동선 요약</span></button>
        {arrange && <button type="button" className="studio-tool" aria-label="자동 정렬" title="자동 정렬" onClick={arrange}>
          <LayoutGrid size={15} aria-hidden="true" /><span>자동 정렬</span></button>}
        {inspect && <button type="button" className="studio-tool" disabled={inspecting} aria-label="이 흐름 검사" title="이 흐름 검사" onClick={inspect}>
          <ScanLine size={15} aria-hidden="true" /><span>{inspecting ? "검사 중" : "이 흐름 검사"}</span></button>}
      </div>
      {children}
    </div>
  </header>;
}
