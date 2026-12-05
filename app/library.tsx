import Link from "next/link";
import { ArrowLeft, Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { libraryFolders, libraryPatterns, librarySources, type LibraryPattern } from "./library-content";
import { LibraryPicker } from "./library-picker";
import "./library.css";

export function LibraryHome({ header }: { header?: ReactNode }) {
  return <div className="stitch">{header}
    <main className="pattern-library">
      <div className="pattern-wrap">
        <h1 className="pattern-heading">다크패턴 라이브러리</h1>
        <p className="pattern-intro">다크패턴은 웹사이트나 앱에서 이용자의 착각이나 부주의를 유도해, 원래 의도와 다른 선택을 하게 만드는 설계예요. 이곳에서는 공정거래위원회가 구분한 4개 범주와 13개 유형을 사례와 개선 화면으로 살펴볼 수 있어요.</p>
        <LibraryPicker folders={libraryFolders} />
        <LibraryReferences />
      </div>
    </main>
  </div>;
}

function LibraryReferences() {
  const guideline = librarySources["가이드라인"];
  const casebook = librarySources["사례집"];
  return <details className="pattern-references">
    <summary>참고 자료</summary>
    <ul>
      <li><a href={guideline.url}>{guideline.title}</a> · PDF 5쪽 · 정의와 분류</li>
      <li><a href={casebook.url}>{casebook.title}</a> · PDF 11쪽 · 구독 해지 예시</li>
      <li><a href="https://www.dbpia.co.kr/journal/articleDetail?nodeId=NODE12131616">구독 해지 단계에서 사용되는 다크패턴에 대한 평가 프레임워크 및 가이드라인 개발</a> · 구독 해지 예시</li>
      <li><a href="https://www.designdb.com/usr/upload/board/zboardphotogallery176/20240914054958652_7492.0.pdf">다크패턴 디자인을 감지하고 방향성을 제시하는 플러그인</a> · 설계 단계 검토의 기획 배경</li>
      <li><a href="https://www.aodr.org/_PR/view/?aidx=45258&bidx=4093">경계선 사례 다크패턴 디자인의 개선 방안과 사용자 특성에 따른 인식 분석</a> · 개선 방향의 기획 배경</li>
    </ul>
  </details>;
}

type Asset = LibraryPattern["assets"]["good"];

function PatternImage({ asset }: { asset: Asset }) {
  return <img src={"/pattern-library/" + asset.path} alt={asset.alt} />;
}

function PatternScene({ asset }: { asset: LibraryPattern["assets"]["case"] }) {
  return <figure className="pattern-case-image">
    <div className="pattern-scene">
      <div className="pattern-scene-person">
        <p className="pattern-scene-quote">{asset.quote}</p>
        <div className="pattern-scene-portrait"><PatternImage asset={{ ...asset, alt: "" }} /></div>
      </div>
      <div className="pattern-scene-context"><PatternImage asset={asset} /></div>
    </div>
    <figcaption>사용자 반응을 보여주는 설명용 예시</figcaption>
  </figure>;
}

export function LibraryDetail({ selected, back, context, header }: {
  selected: LibraryPattern; back?: string; context: string; header?: ReactNode;
}) {
  const siblings = libraryPatterns.filter((pattern) => pattern.group === selected.group);
  const { good, bad } = selected.assets;
  const needsPhoneMask = selected.id === "renewal" || selected.id === "drip";
  const suffix = context ? "?" + context : "";
  return <div className="stitch">{header}
    <main className="pattern-library">
      <div className="pattern-wrap">
        <div className="pattern-detail-navigation">
          <Link className="pattern-back" href="/library"><ArrowLeft size={16} aria-hidden="true" /> 폴더 선택</Link>
          <span>{selected.group}</span>
          {back && <Link className="pattern-action pattern-return" href={back}>검토하던 화면으로 돌아가기</Link>}
        </div>
        <nav className="pattern-tabs" aria-label={selected.group + " 유형"}>
          {siblings.map((pattern) => <Link key={pattern.id} href={"/library/" + pattern.routeId + suffix} scroll={false}
            aria-current={pattern.id === selected.id ? "page" : undefined}>{pattern.name}</Link>)}
        </nav>
        <article className="pattern-detail">
          <section className="pattern-copy">
            <div className="pattern-title">
              <h1>{selected.name}</h1>
              <span className="pattern-risk" data-danger={selected.risk === "위험"} aria-label={"대표 예시 등급 " + selected.risk}>{selected.risk}</span>
            </div>
            <p className="pattern-priority">{selected.priority}</p>
            <p>{selected.definition}</p>
            <div className="pattern-improvement">
              <Check size={20} aria-hidden="true" />
              <div><h2>Lighter 개선안</h2><p>{selected.improvement}</p></div>
            </div>
          </section>
          <PatternScene asset={selected.assets.case} />
          <section className="pattern-copy pattern-case">
            <h2>{selected.name} 사례</h2>
            {selected.caseText.split("\n\n").map((paragraph, index) => {
              const { document, pages } = selected.sources[index];
              const source = librarySources[document as keyof typeof librarySources];
              return <div key={paragraph}>
                <p>{paragraph}</p>
                <a className="pattern-source" href={source.url} title={source.title}>{document} {pages}쪽</a>
              </div>;
            })}
          </section>
          <div className="pattern-comparison" role="group" aria-label="개선 전후 예시">
            {[bad, good].map((asset) => {
              const isGood = asset === good;
              const Icon = isGood ? Check : X;
              return <figure className="pattern-phone-example" key={asset.path}>
                <div className="pattern-phone-art" data-mask={needsPhoneMask || undefined}><PatternImage asset={asset} /></div>
                <figcaption className="pattern-phone-label" data-good={isGood}>
                  <Icon size={18} aria-hidden="true" /> {isGood ? "좋아요" : "안돼요"}
                </figcaption>
              </figure>;
            })}
          </div>
        </article>
      </div>
    </main>
  </div>;
}
