/* eslint-disable @next/next/no-img-element -- These existing case illustrations link to their full-resolution originals. */
import { ArrowLeft, ArrowRight, ChevronRight, CircleCheck, CircleX, ExternalLink, FileText, Folder, FolderOpen } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { libraryFolders, libraryPatterns, librarySources, type LibraryPattern } from "../../../../app/library-content";
import { LibraryRobot } from "./library-robot";
import styles from "./library-shell.module.css";

export const metadata = { title: "다크패턴 라이브러리 · Lighter" };

const libraryTitle = "다크패턴 라이브러리";
type FolderEntry = (typeof libraryFolders)[number];
const folders = libraryFolders.map((folder) => ({
  ...folder,
  patterns: libraryPatterns.filter(({ group }) => group === folder.name),
}));

function folderHref(folder: FolderEntry) {
  return "/library/" + folder.slug;
}

function patternHref(pattern: LibraryPattern) {
  return "/library/" + pattern.routeId;
}

function LibraryReferences() {
  const guideline = librarySources["가이드라인"];
  const casebook = librarySources["사례집"];
  return <details className={styles.references}>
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

function LibraryHome() {
  return <main className={styles.main}>
    <Link className={styles.back} href="/" prefetch={false}><ArrowLeft size={16} aria-hidden="true" /> 로봇 랜딩</Link>
    <section className={styles.home} aria-labelledby="library-title">
      <div className={styles.hero}>
        <div>
          <h1 id="library-title">{libraryTitle}</h1>
          <p>다크패턴은 웹사이트나 앱에서 이용자의 착각이나 부주의를 유도해, 원래 의도와 다른 선택을 하게 만드는 설계예요. 공정거래위원회가 구분한 {folders.length}개 범주와 {libraryPatterns.length}개 유형을 사례와 개선 화면으로 살펴볼 수 있어요.</p>
        </div>
        <LibraryRobot />
      </div>
      <div className={styles.folderPanel}>
        <h2>범주 폴더</h2>
        <ul className={styles.rows}>
          {folders.map((folder) => <li key={folder.slug}>
            <Link className={styles.row} href={folderHref(folder)}>
              <span className={styles.folderIcon}><Folder size={23} aria-hidden="true" /></span>
              <span className={styles.rowCopy}><strong>{folder.name}</strong><span>{folder.description}</span></span>
              <span className={styles.count}>{folder.patterns.length}개 유형</span>
              <ArrowRight size={18} className={styles.arrow} aria-hidden="true" />
            </Link>
          </li>)}
        </ul>
      </div>
    </section>
    <LibraryReferences />
  </main>;
}

function LibraryNavigation({ folder, selected }: { folder: (typeof folders)[number]; selected?: LibraryPattern }) {
  return <aside className={styles.sidebar}>
    <nav aria-label="범주">
      <h2>범주 폴더</h2>
      <ul>
        {folders.map((item) => {
          const active = item.slug === folder.slug;
          const Icon = active ? FolderOpen : Folder;
          return <li key={item.slug}>
            <Link href={folderHref(item)} aria-current={active ? selected ? "location" : "page" : undefined}>
              <Icon size={17} aria-hidden="true" /> <span>{item.name}</span>
              <span className={styles.navCount}>{item.patterns.length}</span>
            </Link>
          </li>;
        })}
      </ul>
    </nav>
    {selected && <nav className={styles.typeNav} aria-label={folder.name + " 유형"}>
      <h2>{folder.name} 유형</h2>
      <ul>
        {folder.patterns.map((pattern) => <li key={pattern.id}>
          <Link href={patternHref(pattern)} aria-current={pattern.id === selected.id ? "page" : undefined}>
            <FileText size={15} aria-hidden="true" /> {pattern.name}
          </Link>
        </li>)}
      </ul>
    </nav>}
  </aside>;
}

function Category({ folder }: { folder: (typeof folders)[number] }) {
  return <section className={styles.category} aria-labelledby="category-title">
    <div className={styles.categoryIntro}>
      <span className={styles.folderIcon}><FolderOpen size={25} aria-hidden="true" /></span>
      <h1 id="category-title">{folder.name}</h1>
      <p>{folder.description}</p>
    </div>
    <div className={styles.typePanel}>
      <h2>세부 유형 <span>{folder.patterns.length}개</span></h2>
      <ul className={styles.rows}>
        {folder.patterns.map((pattern) => <li key={pattern.id}>
          <Link className={styles.row} href={patternHref(pattern)}>
            <span className={styles.fileIcon}><FileText size={20} aria-hidden="true" /></span>
            <span className={styles.rowCopy}><strong>{pattern.name}</strong><span>{pattern.definition}</span></span>
            <ArrowRight size={18} className={styles.arrow} aria-hidden="true" />
          </Link>
        </li>)}
      </ul>
    </div>
  </section>;
}

function ComparisonImage({ asset, improved, mask }: {
  asset: LibraryPattern["assets"]["good"]; improved: boolean; mask: boolean;
}) {
  const src = "/pattern-library/" + asset.path;
  const Icon = improved ? CircleCheck : CircleX;
  return <figure className={styles.example}>
    <figcaption className={styles.exampleLabel} data-improved={improved}>
      <Icon size={19} aria-hidden="true" /> {improved ? "개선 화면" : "문제 화면"}
    </figcaption>
    <div className={styles.art} data-mask={mask || undefined}>
      <img src={src} alt={asset.alt} />
    </div>
    <p className={styles.imageDescription}>{asset.alt}</p>
    <a className={styles.source} href={src} target="_blank" rel="noreferrer">
      원본 이미지 열기 (새 탭) <ExternalLink size={13} aria-hidden="true" />
    </a>
  </figure>;
}

function PatternDetail({ pattern }: { pattern: LibraryPattern }) {
  const { bad, good, case: scene } = pattern.assets;
  const mask = pattern.id === "renewal" || pattern.id === "drip";
  return <article className={styles.detail}>
    <header className={styles.definition}>
      <div className={styles.title}>
        <h1>{pattern.name}</h1>
        <span className={styles.risk} data-danger={pattern.risk === "위험"} aria-label={"대표 예시 등급 " + pattern.risk}>{pattern.risk}</span>
      </div>
      <p>{pattern.definition}</p>
      <p className={styles.priority}>{pattern.priority}</p>
    </header>
    <section className={styles.comparison} aria-labelledby="comparison-title">
      <h2 id="comparison-title">개선 전후 비교</h2>
      <div className={styles.examples}>
        <ComparisonImage asset={bad} improved={false} mask={mask} />
        <ComparisonImage asset={good} improved mask={mask} />
      </div>
      <div className={styles.improvement}>
        <CircleCheck size={21} aria-hidden="true" />
        <div><h3>Lighter 개선안</h3><p>{pattern.improvement}</p></div>
      </div>
    </section>
    <section className={styles.caseStudy} aria-labelledby="case-title">
      <h2 id="case-title">{pattern.name} 사례</h2>
      {pattern.caseText.split("\n\n").map((paragraph, index) => {
        const { document, pages } = pattern.sources[index];
        const source = librarySources[document as keyof typeof librarySources];
        return <div className={styles.caseParagraph} key={paragraph}>
          <p>{paragraph}</p>
          <a className={styles.source} href={source.url} title={source.title}>{document} {pages}쪽</a>
        </div>;
      })}
      <figure className={styles.scene}>
        <a href={"/pattern-library/" + scene.path} target="_blank" rel="noreferrer" aria-label="설명용 예시 원본 이미지 열기 (새 탭)">
          <img src={"/pattern-library/" + scene.path} alt={scene.alt} />
        </a>
        <figcaption>사용자 반응을 보여주는 설명용 예시 · “{scene.quote}”</figcaption>
      </figure>
      <a className={styles.source} href={librarySources["가이드라인"].url} title={librarySources["가이드라인"].title}>
        유형 참고 · 가이드라인 {pattern.guidePages}쪽
      </a>
    </section>
  </article>;
}

export default async function Library({ params }: { params: Promise<{ type?: string[] }> }) {
  const { type = [] } = await params;
  if (type.length > 1) notFound();
  if (!type.length) return <LibraryHome />;

  const selected = libraryPatterns.find(({ routeId }) => routeId === type[0]);
  const folder = folders.find(({ slug, name }) => slug === type[0] || name === selected?.group);
  if (!folder) notFound();

  return <main className={styles.main}>
    <nav className={styles.breadcrumb} aria-label="현재 위치">
      <Link href="/library">{libraryTitle}</Link>
      <ChevronRight size={14} aria-hidden="true" />
      {selected ? <>
        <Link href={folderHref(folder)}>{folder.name}</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <span aria-current="page">{selected.name}</span>
      </> : <span aria-current="page">{folder.name}</span>}
    </nav>
    <div className={styles.browser}>
      <LibraryNavigation folder={folder} selected={selected} />
      {selected ? <PatternDetail pattern={selected} /> : <Category folder={folder} />}
    </div>
    <LibraryReferences />
  </main>;
}
