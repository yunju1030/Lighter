import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { libraryFolders, libraryPatterns, librarySources, type LibraryPattern } from "../../../../../app/library-content";
import styles from "./dossier.module.css";

type RouteProps = { params: Promise<{ type?: string[] }> };
const libraryTitle = "다크패턴 라이브러리";

function findRecord(type: string[] = []) {
  if (type.length > 1) notFound();
  if (type.length === 0) return {};
  const pattern = libraryPatterns.find(({ routeId }) => routeId === type[0]);
  const folder = libraryFolders.find(({ slug, name }) => slug === type[0] || name === pattern?.group);
  if (!folder) notFound();
  return { pattern, folder };
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { pattern, folder } = findRecord((await params).type);
  return {
    title: [pattern?.name ?? folder?.name, libraryTitle, "Lighter"].filter(Boolean).join(" · "),
    description: pattern?.definition ?? folder?.description ?? "네 범주의 파일철을 열어 다크패턴의 실제 사례와 개선 방법을 살펴보세요.",
  };
}

function LibraryReferences() {
  return <details className={styles.references}>
    <summary>라이브러리 참고 자료</summary>
    <ul>
      <li><a href={librarySources["가이드라인"].url}>{librarySources["가이드라인"].title}</a> · PDF 5쪽</li>
      <li><a href={librarySources["사례집"].url}>{librarySources["사례집"].title}</a> · PDF 11쪽</li>
      <li><a href="https://www.dbpia.co.kr/journal/articleDetail?nodeId=NODE12131616">구독 해지 단계에서 사용되는 다크패턴에 대한 평가 프레임워크 및 가이드라인 개발</a></li>
      <li><a href="https://www.designdb.com/usr/upload/board/zboardphotogallery176/20240914054958652_7492.0.pdf">다크패턴 디자인을 감지하고 방향성을 제시하는 플러그인</a></li>
      <li><a href="https://www.aodr.org/_PR/view/?aidx=45258&bidx=4093">경계선 사례 다크패턴 디자인의 개선 방안과 사용자 특성에 따른 인식 분석</a></li>
    </ul>
  </details>;
}

function CaseIndex({ pattern }: { pattern: LibraryPattern }) {
  const records = pattern.caseText.split("\n\n").map((text, index) => {
    const { document, pages } = pattern.sources[index];
    const source = librarySources[document as keyof typeof librarySources];
    return {
      label: document,
      content: <>
        <p>{text}</p>
        <a href={source.url} className={styles.citation} title={source.title}>{document} {pages}쪽 <ArrowUpRight size={14} aria-hidden="true" /></a>
      </>,
    };
  });

  if (pattern.id === "preselect") {
    records.unshift({
      label: "오후상점 체험",
      content: <div className={styles.sampleRecord}>
        <div>
          <p>28,000원짜리 머그를 골랐는데 결제 금액은 31,000원이에요. 3,000원짜리 선물 포장이 기본으로 선택돼 있었기 때문이에요. 기본 체크를 해제하면 직접 선택한 머그 값만 남아요.</p>
          <Link className={styles.citation} href="/about">Lighter 예시 다시 체험하기 <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        <a href="/about/checkout-review.webp" target="_blank" rel="noreferrer" aria-label="오후상점 검토 화면 원본 열기 (새 탭)">
          <Image src="/about/checkout-review.webp" width={1326} height={887} sizes="(max-width: 650px) 80vw, 245px" alt="오후상점 검토 캔버스에서 선물 포장을 기본 해제하는 수정안" />
        </a>
      </div>,
    });
  }

  return <fieldset className={styles.caseIndex}>
    <legend>사례 기록</legend>
    {records.length === 1 ? <div className={styles.caseText}>{records[0].content}</div> :
      <div className={styles.caseTabs}>
        {records.map(({ label, content }, index) => {
          const id = "record-" + pattern.routeId + "-" + index;
          return <Fragment key={id}>
            <input className={styles.radio} type="radio" id={id} name={"case-" + pattern.routeId} defaultChecked={index === 0} />
            <label htmlFor={id}>{label}</label>
            <div className={styles.caseText} role="region" aria-label={label}>{content}</div>
          </Fragment>;
        })}
      </div>}
  </fieldset>;
}

function ComparisonImage({ asset, label, mask }: { asset: LibraryPattern["assets"]["good"]; label: string; mask: boolean }) {
  const src = "/pattern-library/" + asset.path;
  return <figure className={styles.comparisonImage}>
    <figcaption>{label}</figcaption>
    <a className={styles.art} href={src} data-mask={mask || undefined} target="_blank" rel="noreferrer" aria-label={label + " 원본 이미지 열기 (새 탭)"}>
      <Image src={src} width={720} height={1080} sizes="(max-width: 650px) 85vw, 330px" alt={asset.alt} />
    </a>
    <p>{asset.alt}</p>
  </figure>;
}

export default async function LibraryPage({ params }: RouteProps) {
  const { pattern, folder } = findRecord((await params).type);
  if (!pattern || !folder) return <LibraryReferences />;
  const { bad, good, case: example } = pattern.assets;
  const mask = pattern.id === "renewal" || pattern.id === "drip";
  return <>
    <article key={pattern.id} className={styles.dossier} aria-labelledby="binder-title">
      <header className={styles.recordHead}>
        <Link href={"/library/" + folder.slug} className={styles.back}><ArrowLeft size={15} aria-hidden="true" />{folder.name} 선반</Link>
        <h2 id="binder-title">{pattern.name}</h2>
        <p>{pattern.definition}</p>
      </header>
      <CaseIndex pattern={pattern} />
      <section className={styles.comparison}>
        <h2>개선 전후 비교</h2>
        <p>{pattern.improvement}</p>
        <div className={styles.spread}>
          <ComparisonImage asset={bad} label="문제 화면" mask={mask} />
          <ComparisonImage asset={good} label="개선 화면" mask={mask} />
        </div>
      </section>
      <section className={styles.notes}>
        <div>
          <h2>검토할 점</h2>
          <p>{pattern.priority}</p>
          <p className={styles.risk}>대표 예시 등급 · {pattern.risk}</p>
          <a href={librarySources["가이드라인"].url} className={styles.citation}>유형 참고 · 가이드라인 {pattern.guidePages}쪽 <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
        <figure className={styles.illustration}>
          <a href={"/pattern-library/" + example.path} target="_blank" rel="noreferrer" aria-label="설명용 예시 원본 이미지 열기 (새 탭)">
            <Image src={"/pattern-library/" + example.path} width={1240} height={538} sizes="(max-width: 650px) 85vw, 440px" alt={example.alt} />
          </a>
          <figcaption>설명용 예시 · “{example.quote}”</figcaption>
        </figure>
      </section>
    </article>
    <LibraryReferences />
  </>;
}
