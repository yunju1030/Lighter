"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { startCaptureTransition } from "./capture-transition";
import type { CatalogFolder, CatalogItem } from "./catalog";
import styles from "./library-index.module.css";
import guide from "./guide.module.css";

type Props = { items: CatalogItem[]; folders: CatalogFolder[]; category?: CatalogFolder };
type View = { path: string; scrollY: number; routeId: string; expanded?: boolean; focused?: boolean };
const viewKey = "lighter:library:view:";
const detailPath = (item: CatalogItem) => "/library/" + item.routeId;

// Captures are full-length mobile screens. Frame the decision in each pair.
const captureFocus: Record<string, number> = {
  "1": 62, "2": 65, "3": 52, "4": 70, "5": 49, "6": 42, "7": 57,
  "8": 52, "9": 51, "10": 68, "11": 32, "12": 48, "13": 73,
};

function Captures({ item }: { item: CatalogItem }) {
  const focus = { "--capture-focus": captureFocus[item.routeId] + "%" } as CSSProperties;
  return <div className={styles.pair} style={focus}>
    {(["bad", "good"] as const).map(kind => {
      const asset = item.assets[kind];
      return <figure className={styles.frame} key={kind} data-capture-key={kind} data-capture-id={item.routeId}>
        <figcaption>{kind === "bad" ? "문제 화면" : "개선 화면"}</figcaption>
        <div className={styles.crop}>
          <Image src={"/pattern-library/" + asset.path} alt={asset.alt} width={720} height={1080} loading="eager" unoptimized />
        </div>
      </figure>;
    })}
  </div>;
}

export function LibraryIndex(props: Props) {
  return <IndexView key={props.category?.slug ?? "all"} {...props} />;
}

function IndexView({ items, folders, category }: Props) {
  const router = useRouter();
  const page = category ? "/library/" + category.slug : "/library";
  const rows = category ? items.filter(item => item.group === category.name) : items;
  const [activeId, setActiveId] = useState(rows[0]?.routeId);
  const [expandedId, setExpandedId] = useState<string>();
  const root = useRef<HTMLElement>(null);
  const active = rows.find(item => item.routeId === activeId) ?? rows[0];

  useLayoutEffect(() => {
    let view: View;
    try {
      const saved = sessionStorage.getItem(viewKey + page);
      if (!saved) return;
      view = JSON.parse(saved);
    } catch { return; }
    if (view.path !== page || !Number.isFinite(view.scrollY)) return;
    const frame = requestAnimationFrame(() => {
      try { sessionStorage.removeItem(viewKey + page); } catch { /* Still restore the view when storage becomes read-only. */ }
      flushSync(() => {
        setActiveId(view.routeId);
        if (view.expanded) setExpandedId(view.routeId);
      });
      if (view.focused) {
        const triggers = root.current?.querySelectorAll<HTMLElement>('[data-row-id="' + CSS.escape(view.routeId) + '"]');
        Array.from(triggers ?? []).find(trigger => trigger.offsetWidth)?.focus({ preventScroll: true });
      }
      window.scrollTo({ top: view.scrollY, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [page]);

  function showDetail(event: { preventDefault: () => void }, item: CatalogItem) {
    event.preventDefault();
    const href = detailPath(item);
    const view: View = {
      path: page, scrollY: window.scrollY, routeId: item.routeId,
      expanded: expandedId === item.routeId, focused: Boolean(root.current?.querySelector(":focus-visible")),
    };
    try {
      const json = JSON.stringify(view);
      sessionStorage.setItem(viewKey + page, json);
      sessionStorage.setItem("lighter:library:return:" + href, json);
    } catch { /* Links also work when browser storage is unavailable. */ }
    if (item.routeId !== activeId) flushSync(() => setActiveId(item.routeId));
    const frames = root.current?.querySelectorAll<HTMLElement>('[data-capture-id="' + CSS.escape(item.routeId) + '"]');
    const sources = Array.from(frames ?? []).filter(frame => frame.offsetWidth > 0);
    startCaptureTransition(href, sources, animated => router.push(href, { scroll: !animated }));
  }

  function toggle(item: CatalogItem) {
    const next = expandedId !== item.routeId;
    setActiveId(item.routeId);
    setExpandedId(next ? item.routeId : undefined);
    if (next) router.prefetch(detailPath(item));
  }

  function activate(item: CatalogItem) {
    if (activeId !== item.routeId) setActiveId(item.routeId);
    router.prefetch(detailPath(item));
  }

  return <section ref={root} className={styles.index} aria-labelledby="library-index-title">
    <header className={styles.intro}>
      <h1 id="library-index-title">다크패턴 라이브러리</h1>
      <div className={styles.introGuide}>
        <span className={guide.dock} data-flight-dock="library" data-flight-look="right" aria-hidden="true" />
        <p>{items.length}가지 다크패턴의 문제 화면과 개선안을 살펴보세요.</p>
      </div>
    </header>
    <nav className={styles.filters} aria-label="다크패턴 분류">
      <Link className={styles.filter} href="/library" aria-current={!category ? "page" : undefined} scroll={false}>
        전체 <small>{items.length}</small>
      </Link>
      {folders.map(folder => <Link key={folder.slug} className={styles.filter}
        href={"/library/" + folder.slug} aria-current={category?.slug === folder.slug ? "page" : undefined} scroll={false}>
        {folder.name} <small>{items.filter(item => item.group === folder.name).length}</small>
      </Link>)}
    </nav>
    <div className={styles.layout}>
      <ol className={styles.rows} aria-label={(category?.name ?? "전체") + " 유형"}>
        {rows.map(item => {
          const href = detailPath(item);
          const open = expandedId === item.routeId;
          const label = <><span className={styles.number} aria-hidden="true">{item.routeId.padStart(2, "0")}</span>
            <span className={styles.name}>{item.name}</span></>;
          return <li className={styles.row} key={item.routeId} data-active={active?.routeId === item.routeId || undefined}>
            <Link href={href} prefetch={false} className={styles.rowLink} data-row-id={item.routeId}
              onPointerEnter={e => { if (e.pointerType !== "touch") activate(item); }}
              onFocus={() => activate(item)} onNavigate={e => showDetail(e, item)}>
              {label}<span className={styles.routeMark}><span>{item.group}</span><ArrowUpRight size={23} strokeWidth={1.55} aria-hidden /></span>
            </Link>
            <button type="button" className={styles.rowToggle} data-row-id={item.routeId} onClick={() => toggle(item)}
              aria-expanded={open} aria-controls={open ? "preview-" + item.routeId : undefined}>
              {label}<span className={styles.routeMark}><ChevronDown size={20} strokeWidth={1.55} aria-hidden /></span>
            </button>
            {open && <div className={styles.inlinePreview} id={"preview-" + item.routeId}>
              <div className={styles.stage} data-group={item.group}><Captures item={item} /></div>
              <p className={styles.mobileDef}>{item.definition}</p>
              <Link href={href} className={styles.more} onNavigate={e => showDetail(e, item)}>사례 자세히 보기 <ArrowRight size={16} aria-hidden /></Link>
            </div>}
          </li>;
        })}
      </ol>
      {active && <aside className={styles.preview} aria-label="선택한 유형의 화면 미리보기">
        <div className={styles.caption}>
          <span className={guide.dock} data-flight-dock="library" data-flight-look="right" aria-hidden="true" />
          <h2>{active.name}</h2>
          <Link href={detailPath(active)} className={styles.go} aria-label={active.name + " 상세 보기"} onNavigate={e => showDetail(e, active)}><ArrowUpRight size={20} strokeWidth={1.6} aria-hidden /></Link>
        </div>
        <div className={styles.stage} data-group={active.group}>
          <Link href={detailPath(active)} className={styles.stageLink} onNavigate={e => showDetail(e, active)} aria-label={active.name + " 사례 보기"}>
            <Captures key={active.routeId} item={active} />
          </Link>
        </div>
        <p className={styles.summary}>{active.definition}</p>
      </aside>}
    </div>
  </section>;
}
