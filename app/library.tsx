"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useState } from "react";
import Markdown from "react-markdown";
import { StitchHeader, StitchLibraryShelf } from "./stitch-templates";
import type { reviewCriteria } from "../server/review-criteria";

type Pattern = { id: string; title: string; question: string; body: string };
export type Category = { name: string; patterns: Pattern[] };

export function Library({ categories, guide, criteria, selected, back, context }: {
  categories: Category[]; guide: string; selected?: string; back?: string; context: string;
  criteria: Awaited<ReturnType<typeof reviewCriteria>>;
}) {
  const [query, setQuery] = useState("");
  const [all,setAll] = useState(false);
  const router = useRouter();
  const patterns = categories.flatMap(({ name, patterns }) => patterns.map((pattern) => ({ ...pattern, category: name })));
  const active = patterns.find((pattern) => pattern.id === (selected ?? "4")) ?? patterns[0];
  const current = categories.findIndex(({name})=>name===active?.category);
  const criterion = criteria.entries.find(({ id }) => id === active?.id);
  const needle = query.trim().toLowerCase().replace(/\s+/g, "");
  const matches = patterns.filter((pattern) => (all || pattern.category === active?.category) &&
    [pattern.title, pattern.question, pattern.body, pattern.category].join(" ").toLowerCase().replace(/\s+/g, "").includes(needle));
  const libraryHref = (id: string) => "/library/" + id + (context ? "?" + context : "");
  function pick(index:number) {
    setQuery("");
    setAll(false);
    const category = categories[index];
    if (category && category.name!==active?.category && category.patterns[0]) router.push(libraryHref(category.patterns[0].id),{scroll:false});
  }
  return <div className="stitch"><StitchHeader /><main>
    {back && <div className="bg-light-primary-container/60 border-b border-cobalt-selection/30"><div className="max-w-[1280px] mx-auto px-4 md:px-8 py-2.5 flex flex-wrap items-center justify-between gap-gutter-sm"><span className="text-label-md">스튜디오에서 관련 사례를 확인하고 있습니다.</span><Link className="button primary" href={back}>검토하던 화면으로 돌아가기</Link></div></div>}
    <StitchLibraryShelf active={current} select={pick} />
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-12 flex flex-col gap-gutter-xl">
      <section id="stitch-library-list" className="panel library-list" aria-label="유형 목록">
        <label className="search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="유형, 사례 또는 개선안 검색" aria-label="유형, 사례 또는 개선안 검색" /></label>
        <div className="filters" role="group" aria-label="범주 선택">
          <button className="chip" aria-pressed={all} onClick={()=>setAll(true)}>전체</button>
          {categories.map(({name},index)=><button key={name} className="chip" aria-pressed={!all&&current===index} onClick={()=>pick(index)}>{name}</button>)}
        </div>
        <p className="result-count" aria-live="polite">유형 {matches.length}개</p>
        {matches.length === 0 && <p>검색 결과가 없어요.</p>}
        {categories.map(({ name }) => {
          const group = matches.filter((pattern) => pattern.category === name);
          return group.length > 0 && <div className="pattern-group" key={name}><h2>{name}</h2>
            {group.map((pattern) => <Link key={pattern.id} href={libraryHref(pattern.id)} scroll={false} aria-current={active?.id === pattern.id ? "page" : undefined}>{pattern.title}</Link>)}
          </div>;
        })}
      </section>
      <article className="flex flex-col gap-gutter-lg">
        {active ? <>
          <header className="flex flex-col gap-gutter-sm border-b border-light-outline-variant pb-6"><div className="flex items-center justify-between"><span className="badge">{active.category}</span>
            <div className="flex items-center gap-gutter-xs">
              <button type="button" className="icon-button" aria-label="이전 폴더" onClick={()=>pick((current+categories.length-1)%categories.length)}><ChevronLeft size={18}/></button>
              <button type="button" className="icon-button" aria-label="다음 폴더" onClick={()=>pick((current+1)%categories.length)}><ChevronRight size={18}/></button>
            </div>
          </div><h2 className="text-headline-lg">{active.title}</h2><p className="text-body-lg text-light-on-surface-variant">{active.question}</p></header>
          {criterion && <><section className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-6 flex flex-col gap-gutter-md" aria-label="LIGHTER 판정기준">
            <h3 className="text-headline-sm">LIGHTER 판정기준 {criteria.version}</h3>
            <p><strong>우선 수정에 필요한 증거</strong> · {criterion.required}</p>
            <p><strong>추가 확인</strong> · {criterion.confirmation}</p>
          </section>
          <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg" aria-label="수정 전후 비교">
            <div className="border border-light-outline-variant bg-light-surface-container-low rounded-md p-5"><h3 className="text-headline-sm mb-2">수정 전 · 문제 상황</h3><p className="text-body-md">{criterion.required}</p></div>
            <div className="border-2 border-cobalt-selection rounded-md p-5"><h3 className="text-headline-sm mb-2">수정 후 · 개선 기준</h3><p className="text-body-md">{criterion.improvement}</p></div>
          </section>
          <p className="text-body-sm text-light-on-surface-variant">예외 · {criterion.exception}</p></>}
          <div className="markdown"><Markdown components={{
            li({ children }) {
              const label = String(Array.isArray(children) ? children[0] : children);
              const marker = label.startsWith("화면 예시") ? "설명용 예시" :
                label.startsWith("실제 제재 사례") ? "공정위 제재 사례" :
                label.startsWith("연구 근거") ? "연구 근거" :
                label.startsWith("국내 모니터링") ? "국내 모니터링" :
                label.startsWith("이용자 반응") ? "설문" :
                label.startsWith("실제") ? label.includes("법령 해석 판결") ? "법원 판결" : "실제 사건" : "개선안";
              return <li><span className="badge">{marker}</span><div>{children}</div></li>;
            },
          }}>{active.body}</Markdown></div>
        </> : <div className="detail-heading"><BookOpen size={24} /><h2>다크패턴 유형 살펴보기</h2><p>유형을 선택하면 확인 기준과 개선안, 관련 자료를 볼 수 있어요.</p></div>}
        <details className="guide"><summary>카드 사용법과 공정위 자료</summary><Markdown>{guide}</Markdown></details>
      </article>
    </div>
  </main></div>;
}
