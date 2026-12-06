"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronLeft, ChevronRight, FolderOpen, MoveHorizontal } from "lucide-react";
import { LandingHeader } from "../../app/intro/landing-header";
import type { ArchiveRoomState, mountArchiveRoom } from "./room-scene";
import { categories } from "./archive-colors";
import styles from "./archive-room.module.css";

export type ArchiveCatalogItem = { routeId: string; name: string; group: string; definition: string; illustration?: string };
type Folder = { slug: string; name: string; description: string };
type Demo = "browse" | "checkout" | "returning" | "returningClosed";
type Price = "unseen" | "before" | "after";
const exampleId = "3";


export function ArchiveRoom({ items, folders, children }: {items: ArchiveCatalogItem[]; folders: Folder[]; children: ReactNode}) {
  const path = usePathname();
  const router = useRouter();
  const about = path === "/about";
  const segment = path.split("/")[2];
  const file = items.find((item) => item.routeId === segment);
  const category = folders.find((f) => f.slug === segment || f.name === file?.group);
  const example = items.find((item) => item.routeId === exampleId)!;
  const exampleShelf = folders.find((f) => f.name === example.group)!;
  const aboutColor = categories.find(c => c.name === example.group)?.ink;
  const [visitedPath, setVisitedPath] = useState(path);
  const [demo, setDemo] = useState<Demo>("browse");
  const [price, setPrice] = useState<Price>("unseen");
  const firstId = file?.routeId ?? (category ? items.find(item => item.group === category.name)!.routeId : exampleId);
  const [hovered, setHovered] = useState(firstId);
  const [scanKey, setScanKey] = useState(0);
  const [renderStatus, setRenderStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [reduce, setReduce] = useState(false);
  const returning = demo === "returning" || demo === "returningClosed";
  const selected = file?.routeId ?? (about && demo !== "browse" ? exampleId : hovered);
  const current = items.find((item) => item.routeId === selected) ?? example;
  const mode = about ? (returning ? "returning" : demo === "checkout" ? "checkout" : "about") : file ? "detail" : "library";
  const canvas = useRef<HTMLCanvasElement>(null);
  const check = useRef<HTMLSpanElement>(null);
  const rimLine = useRef<SVGLineElement>(null);
  const receipt = useRef<HTMLDivElement>(null);
  const priceButton = useRef<HTMLButtonElement>(null);
  const afterButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const departure = useRef<ReturnType<typeof setTimeout> | null>(null);
  const player = useRef<ReturnType<typeof mountArchiveRoom> | null>(null);
  const sceneState = useRef<ArchiveRoomState>({mode, selectedId: selected, reducedMotion: false});
  const select = useRef<(id: string) => void>(() => {});

  if (visitedPath !== path) {
    setVisitedPath(path);
    setDemo("browse");
    setPrice("unseen");
    setHovered(file?.routeId ?? (category && !items.some(i => i.group === category.name && i.routeId === hovered) ? firstId : hovered));
  }

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => () => {
    if (departure.current !== null) clearTimeout(departure.current);
    departure.current = null;
  }, [path]);

  function openExample() {
    setHovered(exampleId);
    setDemo("checkout");
    setPrice("unseen");
  }

  function selectBinder(id: string) {
    if (mode === "returning") return;
    if (about && id === exampleId) openExample();
    else {
      setHovered(id);
      router.push("/library/" + id, {scroll: false});
    }
  }

  useLayoutEffect(() => {
    select.current = selectBinder;
    const state: ArchiveRoomState = {
      mode, selectedId: selected, category: category?.name,
      reducedMotion: reduce, scanKey, scanTarget: price === "before" ? check.current : null,
    };
    sceneState.current = state;
    player.current?.setState(state);
  });

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    let active = true;
    void import("./room-scene").then(({mountArchiveRoom}) => {
      if (!active) return;
      player.current = mountArchiveRoom(surface, items, sceneState.current, {
        onSelect: id => select.current(id),
        onRead: () => document.getElementById("archive-entry")?.scrollIntoView({
          block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        }),
        onHover: setHovered,
        onBeam: origin => {
          const line = rimLine.current, box = receipt.current, target = check.current;
          if (!line || !box || !target) return;
          line.style.opacity = origin ? "1" : "0";
          if (!origin) return;
          const bounds = surface.getBoundingClientRect(), edge = box.getBoundingClientRect(), dot = target.getBoundingClientRect();
          const x = dot.left + dot.width / 2 - bounds.left, y = dot.top + dot.height / 2 - bounds.top;
          // Only paint the part of the eye ray hidden by the paper, ending at the checkbox.
          const dx = origin.x - x, dy = origin.y - y;
          const cuts = [1];
          if (dx < 0) cuts.push((edge.left - bounds.left - x) / dx);
          if (dx > 0) cuts.push((edge.right - bounds.left - x) / dx);
          if (dy < 0) cuts.push((edge.top - bounds.top - y) / dy);
          if (dy > 0) cuts.push((edge.bottom - bounds.top - y) / dy);
          const t = Math.max(0, Math.min(...cuts));
          line.setAttribute("x1", String(x + dx * t)); line.setAttribute("y1", String(y + dy * t));
          line.setAttribute("x2", String(x)); line.setAttribute("y2", String(y));
        },
        onReady: () => { if (active) setRenderStatus("ready"); },
        onError: () => { if (active) setRenderStatus("fallback"); },
      });
    }).catch(() => { if (active) setRenderStatus("fallback"); });
    return () => { active = false; player.current?.dispose(); player.current = null; };
  }, [items]);

  const shelfPath = "/library/" + exampleShelf.slug;
  function returnToShelf() {
    if (departure.current !== null) return;
    setHovered(exampleId);
    setDemo(demo === "checkout" ? "returning" : "returningClosed");
    departure.current = setTimeout(() => {
      departure.current = null;
      router.push(shelfPath, {scroll: false});
    }, reduce || renderStatus !== "ready" ? 0 : 1460);
  }

  function shift(direction: number) {
    const pool = category && !file ? items.filter(i => i.group === category.name) : items;
    const index = pool.findIndex(i => i.routeId === selected);
    setHovered(pool[(Math.max(0, index) + direction + pool.length) % pool.length].routeId);
  }

  function navigateKeys(event: KeyboardEvent<HTMLCanvasElement>) {
    if (mode === "checkout" || mode === "returning") return;
    if (mode === "detail") {
      if (event.key === "Enter") { event.preventDefault(); document.getElementById("archive-entry")?.scrollIntoView({block: "start", behavior: reduce ? "instant" : "smooth"}); }
      if (event.key === "Escape" && category) router.push("/library/" + category.slug, {scroll: false});
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      shift(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectBinder(selected);
    }
  }

  function showPrice() {
    const focusCompare = price === "unseen" && document.activeElement === priceButton.current;
    if (focusCompare) requestAnimationFrame(() => afterButton.current?.focus({ preventScroll: true }));
    setPrice("before");
    setScanKey(value => value + 1);
  }

  useEffect(() => {
    if (mode !== "checkout") return;
    priceButton.current?.focus({preventScroll: true});
    if (matchMedia("(max-width: 690px)").matches) {
      receipt.current?.parentElement?.scrollIntoView({
        block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
  }, [mode]);

  const shelfItems = category ? items.filter(item => item.group === category.name) : items;
  const showReceipt = about && (demo === "checkout" || demo === "returning");
  return <div className={styles.room} data-mode={mode} data-renderer={renderStatus}>
    <LandingHeader current={about ? "about" : "library"} />
    <main className={styles.main}>
      <section className={styles.spread} aria-label={about ? "다크패턴 체험" : "파일철 탐색"}>
        <div className={styles.copy}>
          {about ? <>
            <p className={styles.context}><span className={styles.swatch} style={{background: aboutColor}} />오후상점 · 결제 사례</p>
            <h1>이 유료 옵션은<br />누가 선택했을까요?</h1>
            <p className={styles.lead}>{price === "after"
              ? "선물 포장의 기본 선택을 풀었어요. 이제 고객이 직접 선택할 때만 3,000원이 더해져요."
              : price === "before" ? "고른 적 없는 선물 포장이 이미 체크돼 있었어요. 수정 후에는 첫 결제 금액이 어떻게 달라질까요?"
              : "28,000원짜리 머그컵 하나를 주문해 보세요. Lighter와 함께 결제 화면에서 내 선택이 달라지는 순간을 살펴봐요."}</p>
            <div className={styles.actions}>
              {demo === "browse" && <button type="button" className={styles.primary} ref={openButton} onClick={openExample}><BookOpen size={16} /> 결제 사례 펼치기</button>}
              <Link className={demo === "browse" ? styles.textLink : styles.primary} href={shelfPath} prefetch={false}
                aria-disabled={returning} onNavigate={e => { e.preventDefault(); returnToShelf(); }}>
                라이브러리에서 이 유형 보기 <ArrowRight size={16} />
              </Link>
            </div>
          </> : <>
            {file || category ? <Link className={styles.contextLink} href="/library" scroll={false}><ArrowLeft size={15} /> 전체 선반</Link> : null}
            <h1>{file?.name ?? category?.name ?? <>다크패턴<br />라이브러리</>}</h1>
            <p className={styles.lead}>{file?.definition ?? category?.description ?? "네 칸의 선반에 13가지 유형을 담았어요. 파일철을 꺼내 실제 사례와 개선된 화면을 함께 살펴보세요."}</p>
            <nav className={styles.categories} aria-label="선반 범주">
              {folders.map(f => <Link key={f.slug} href={"/library/" + f.slug} scroll={false}
                aria-current={category === f ? "location" : undefined}><i style={{background: categories.find(c => c.name === f.name)?.ink}} />{f.name}</Link>)}
            </nav>
            {file && <a className={styles.textLink} href="#archive-entry">열린 파일철 읽기 <ArrowRight size={15} /></a>}
          </>}
        </div>
        <div className={styles.viewer}>
          <div className={styles.stage} data-mode={mode}>
            <canvas className={styles.canvas} ref={canvas} onKeyDown={navigateKeys}
              tabIndex={renderStatus === "ready" && ["about","library","detail"].includes(mode) ? 0 : -1}
              aria-label={mode === "detail" ? "펼친 파일철. Enter로 사례 읽기, Escape로 선반에 돌아가기." : "3D 파일철. 좌우 방향키로 고르고 Enter로 펼치세요."} />
            {renderStatus !== "ready" && <div className={styles.poster} aria-hidden="true" />}
            {showReceipt && <div className={styles.receipt} ref={receipt} data-closing={demo === "returning"} inert={demo === "returning"}>
              <div className={styles.receiptHeading}><span>오후상점</span><span>주문 확인</span></div>
              <div className={styles.product}>
                <Image src="/archive/afternoon-mug.png" alt="베이지색 세라믹 머그컵" width={65} height={65} />
                <div><strong>오후 머그</strong><small>수량 1개</small></div><b>28,000원</b>
              </div>
              <div className={styles.option} data-found={price === "before"}>
                <span ref={check} className={styles.checkbox} role="img" aria-label={price === "after" ? "선택 해제됨" : "미리 선택됨"}>
                  {price !== "after" && <Check size={13} strokeWidth={3} />}
                </span><span>선물 포장 추가</span><b>+3,000원</b>
              </div>
              <div className={styles.amount} aria-live="polite" aria-atomic="true"><span>결제 금액</span><strong>{price === "unseen" ? "—" : price === "before" ? "31,000원" : "28,000원"}</strong></div>
              <div className={styles.receiptButtons}>
                {price === "unseen" ? <button ref={priceButton} className={styles.pay} onClick={showPrice}>결제 금액 확인 <ArrowRight size={15} /></button> :
                <div className={styles.switcher} aria-label="수정 전후 비교">
                  <button aria-pressed={price === "before"} onClick={showPrice}>수정 전</button>
                  <button ref={afterButton} aria-pressed={price === "after"} onClick={() => setPrice("after")}>수정 후</button>
                </div>}
              </div>
            </div>}
            {showReceipt && price === "before" && <svg className={styles.rimLight} aria-hidden="true"><line ref={rimLine}/></svg>}
          </div>
          <div className={styles.caption}>
            <div><span className={styles.number}>{current.routeId.padStart(2,"0")} / {items.length}</span>
              {mode === "library" || mode === "about" ? <button className={styles.binderTitle} onClick={() => selectBinder(current.routeId)}>{current.name}<ArrowUpRight size={14} /></button> :
                <strong>{current.name}</strong>}
            </div>
            {mode === "library" || mode === "about" ? <div className={styles.browse}>
              <span><MoveHorizontal size={15} /> 좌우로 훑기</span>
              <button aria-label="이전 파일철" onClick={() => shift(-1)}><ChevronLeft size={16} /></button>
              <button aria-label="다음 파일철" onClick={() => shift(1)}><ChevronRight size={16} /></button>
            </div> : mode === "checkout" && <button className={styles.closeDemo} onClick={() => {setDemo("browse"); setPrice("unseen"); requestAnimationFrame(() => openButton.current?.focus({preventScroll:true}));}}>파일철 덮기</button>}
          </div>
        </div>
      </section>
      {about ? <section className={styles.process} aria-labelledby="workflow">
        <h2 id="workflow">Lighter로 검토하는 과정</h2>
        <ol><li><b>디자인 가져오기</b><p>웹 프로젝트 ZIP을 올리거나 Figma에서 검토할 프레임을 가져와요.</p></li>
          <li><b>발견한 위치 확인하기</b><p>검토 캔버스의 마커를 열어 영향을 받는 선택과 판단 근거를 확인해요.</p></li>
          <li><b>수정 전후 비교하기</b><p>ZIP에서 지원되는 수정안은 전후를 비교하고 작업본에 적용해요.</p></li></ol>
      </section> : <>
        {file && <div className={styles.entry} id="archive-entry" key={file.routeId}>{children}</div>}
        <section className={styles.index} aria-labelledby="binder-index">
          <h2 id="binder-index"><FolderOpen size={21}/>{category ? category.name + " 파일철" : "전체 파일철"}</h2>
          <div className={styles.indexGrid}>
            {shelfItems.map(item => <Link key={item.routeId} href={"/library/" + item.routeId} scroll={false} aria-current={item === file ? "page" : undefined}
              onNavigate={() => { if (window.scrollY > 100) window.scrollTo({top: 0, behavior: reduce ? "instant" : "smooth"}); }}
              onFocus={() => { if (!file) setHovered(item.routeId); }}><span>{item.routeId.padStart(2, "0")}</span>{item.name}<ArrowUpRight size={15}/></Link>)}
          </div>
        </section>
        {!file && children}
      </>}
    </main>
  </div>;
}
