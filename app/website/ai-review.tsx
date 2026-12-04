"use client";

import Link from "next/link";
import { BookOpen, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Finding } from "./inspection";
import type { WebsiteWork } from "./archive";
import { pickReviewFiles } from "./ai-pick";
import type { AiFinding, AiReview } from "../../server/claude-review";

export type { AiFinding };

// 판정기준표·라이브러리 유형 이름 (id → 제목)
export const aiTypeTitles: Record<string, string> = {
  "1": "숨은갱신", "2": "순차공개 가격책정", "3": "특정옵션의 사전선택", "4": "잘못된 계층구조", "5": "거짓 할인",
  "6": "거짓 추천", "7": "유인 판매", "8": "위장 광고", "9": "속임수 질문", "10": "취소·탈퇴 등의 방해",
  "11": "숨겨진 정보", "12": "가격비교 방해", "13": "반복간섭",
  "time-limit": "시간제한 알림", "forced-enrollment": "강제 등록·가입", "confirmshaming": "감정적 압박 문구", "scarcity": "거짓 희소성",
};

type State = { status: "idle" | "running" | "done" | "failed" | "off"; review?: AiReview; message?: string };
const textLike = /\.(?:html?|css|m?js|jsx|tsx?|vue|svelte|jinja2?|j2|njk|twig|hbs|ejs|liquid|json|ya?ml|po|properties)$/i;
const cacheKey = (id: string) => "lighter.ai-review.v1:" + id;

export function useAiReview(work: WebsiteWork, online: boolean) {
  const [state, setState] = useState<State>(() => {
    try {
      const saved = localStorage.getItem(cacheKey(work.id));
      if (saved) return { status: "done", review: JSON.parse(saved) as AiReview };
    } catch {}
    return { status: online ? "idle" : "off", message: online ? undefined : "AI 검토는 로그인한 계정 프로젝트에서 사용할 수 있어요." };
  });

  const run = useCallback(async () => {
    setState({ status: "running" });
    const decoder = new TextDecoder();
    const files = work.files.filter(({ path }) => textLike.test(path)).map(({ path, bytes }) => ({ path, text: decoder.decode(bytes) }));
    const { picked, skipped } = pickReviewFiles(files, work.entry);
    try {
      const response = await fetch("/api/website-review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: work.name, entry: work.entry, files: picked, skipped }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setState({ status: response.status === 503 || response.status === 401 ? "off" : "failed", message: data.error ?? "AI 검토에 실패했어요. 규칙 검사 결과만 표시합니다." });
        return;
      }
      try { localStorage.setItem(cacheKey(work.id), JSON.stringify(data)); } catch {}
      setState({ status: "done", review: data as AiReview });
    } catch {
      setState({ status: "failed", message: "AI 검토 서버에 연결할 수 없어요. 규칙 검사 결과만 표시합니다." });
    }
  }, [work]);

  // 처음 열 때 한 번 자동으로 1차 검토
  useEffect(() => { if (state.status === "idle") void run(); }, [state.status, run]);
  return { ...state, run };
}

// 같은 유형이고 같은 페이지 근처 줄이면 규칙 결과와 일치로 본다
export function matchesRule(item: AiFinding, page: string, rules: Finding[]) {
  return item.file === page && rules.some((rule) => rule.typeId === item.typeId && Math.abs(rule.line - item.line) <= 3);
}

export function AiFindingList({ ai, page, rules, selected, select, disabled }: {
  ai: ReturnType<typeof useAiReview>; page: string; rules: Finding[]; selected?: number; select: (index: number) => void; disabled?: boolean;
}) {
  const findings = ai.review?.findings ?? [];
  return <>
    <div className="section-head"><h2><Sparkles size={16} aria-hidden="true" /> AI 검토</h2>
      <span className="badge">{ai.status === "running" ? "검토 중" : findings.length + "개"}</span></div>
    <div className="finding-list">
      {ai.status === "running" && <p role="status" className="muted">Claude가 코드 전체를 읽는 중이에요. 1~2분 걸려요.</p>}
      {(ai.status === "failed" || ai.status === "off") && <p className="muted" role="status">{ai.message}</p>}
      {findings.map((item, index) => <button key={index} className="finding" aria-pressed={selected === index} disabled={disabled} onClick={() => select(index)}>
        <strong>{item.severity === "red" ? "!" : "?"} {item.title}</strong>
        <small>{matchesRule(item, page, rules) ? "규칙·AI 일치" : "AI"} · {aiTypeTitles[item.typeId] ?? item.typeId} · {item.file}{item.located ? ":" + item.line : ""}</small>
      </button>)}
      {ai.status === "done" && !findings.length && <p className="muted">AI 발견 0건</p>}
      {ai.status === "done" && ai.review?.summary && <p className="muted">{ai.review.summary}</p>}
      {(ai.status === "done" || ai.status === "failed") && <button className="text-button" disabled={disabled} onClick={() => void ai.run()}>AI로 다시 검토</button>}
    </div>
  </>;
}

export function AiFindingDetail({ item, libraryQuery, onLibraryNavigate }: { item: AiFinding; libraryQuery: string; onLibraryNavigate: () => void }) {
  return <>
    <h2><span className="mark">{item.severity === "red" ? "!" : "?"}</span>{aiTypeTitles[item.typeId] ?? item.title}</h2>
    <p className="muted">AI 검토 · Claude가 코드에서 찾은 항목이에요. 최종 판단 전에 실제 화면에서 확인해 주세요.</p>
    <section><h3>관찰한 사실</h3><p>{item.observation || item.title}</p></section>
    <section><h3>근거 코드</h3><p className="mono">{item.file}{item.located ? ":" + item.line + ":" + item.column : " (위치 미확인)"}</p>{item.quote && <p className="mono evidence-context">{item.quote}</p>}</section>
    {item.purpose && <section><h3>원래 상업적 목적</h3><p>{item.purpose}</p></section>}
    <section className="change"><h3>{item.remedy === "remove" ? "개선안 · 제거 권장" : "개선안 · 목적은 지키는 대안"}</h3><p>{item.proposal}</p>
      {item.remedy === "remove" && <p className="muted">거짓 표시 자체인 유형이라 다듬는 대신 제거를 제안해요.</p>}</section>
    {item.after && <section><h3>수정 예시 코드</h3><pre className="mono">{item.after}</pre></section>}
    {/^\d+$/.test(item.typeId) && <Link className="library-link" href={"/library/" + item.typeId + "?" + libraryQuery} onNavigate={onLibraryNavigate}><BookOpen size={18} />관련 유형 보기</Link>}
  </>;
}
