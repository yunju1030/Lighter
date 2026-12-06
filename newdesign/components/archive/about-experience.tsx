"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import type { CaptureAsset } from "./catalog";
import { FlipQuestion } from "./flip-question";
import { useCheckout } from "./checkout-order";
import { ArrowRight, Check, Coffee, Pause, Play } from "lucide-react";
import { startCaptureTransition } from "./capture-transition";
import styles from "./about-experience.module.css";
import guide from "./guide.module.css";

export function CheckoutDemo({ placement }: { placement: "about" | "detail" }) {
  const [{ version, wrapped }, updateOrder] = useCheckout();
  const reviewButton = useRef<HTMLButtonElement>(null);
  const afterButton = useRef<HTMLButtonElement>(null);
  const revealed = version !== "unseen";

  function revealAmount() {
    const moveFocus = document.activeElement === reviewButton.current;
    updateOrder({ version: "before", wrapped });
    if (moveFocus) requestAnimationFrame(() => afterButton.current?.focus({ preventScroll: true }));
  }

  return (
    <div className={styles.capture} data-capture-key={placement === "about" ? "checkout" : undefined} data-capture-target={placement === "detail" ? "checkout" : undefined} data-placement={placement}>
      <div className={styles.shopBar}>
        <span className={styles.merchant}><Coffee size={20} strokeWidth={1.7} aria-hidden="true" />오후상점</span>
        <span>주문 / 결제</span>
      </div>
      <div className={styles.purchase}>
        <div className={styles.product}>
          <Image src="/archive/afternoon-mug.png" alt="베이지색 세라믹 머그컵" width={94} height={94} sizes="94px" />
          <div className={styles.productText}><strong>오후 머그</strong><span>수량 1개 · 무료 배송</span></div>
          <strong className={styles.price}>28,000<span>원</span></strong>
        </div>
        <label className={styles.option} data-found={version === "before" && wrapped}>
          <input type="checkbox" checked={wrapped} onChange={event => updateOrder({ version, wrapped: event.target.checked })} />
          <span className={styles.checkbox} aria-hidden="true">{wrapped && <Check size={14} strokeWidth={3} />}</span>
          <span>선물 포장 추가</span>
          <strong>+3,000원</strong>
        </label>
        <div className={styles.total} aria-live="polite" aria-atomic="true">
          <span>결제 금액</span>
          {revealed ? <strong>{wrapped ? "31,000" : "28,000"}<small>원</small></strong> : <span className={styles.pendingAmount} aria-label="확인 전">—</span>}
        </div>
        {revealed ? (
          <div className={styles.compare} role="group" aria-label="수정 전후 비교" data-version={version}>
            <button aria-pressed={version === "before"} onClick={() => updateOrder({ version: "before", wrapped: true })}>수정 전</button>
            <button ref={afterButton} aria-pressed={version === "after"} onClick={() => updateOrder({ version: "after", wrapped: false })}>수정 후</button>
          </div>
        ) : (
          <button ref={reviewButton} className={styles.pay} onClick={revealAmount}>결제 금액 확인 <ArrowRight size={17} aria-hidden="true" /></button>
        )}
      </div>
    </div>
  );
}

export type AboutExample = {
  id: string;
  group: string;
  name: string;
  routeId: string;
  lines: readonly [string, string];
  prompt: string;
  notes: Record<"bad" | "good", string> | null;
  assets: Record<"bad" | "good", CaptureAsset>;
};

function Comparison({ example, kind, onCompare }: {
  example: AboutExample;
  kind: "bad" | "good";
  onCompare: (kind: "bad" | "good") => void;
}) {
  const asset = example.assets[kind];
  return <div className={styles.comparisonCard}>
    <div className={styles.comparisonHeader}>
      <strong>{example.name}</strong>
      <div className={styles.comparisonSwitch} role="group" aria-label="사례 수정 전후 비교">
        <button type="button" aria-pressed={kind === "bad"} onClick={() => onCompare("bad")}>수정 전</button>
        <button type="button" aria-pressed={kind === "good"} onClick={() => onCompare("good")}>수정 후</button>
      </div>
    </div>
    <div className={styles.exhibit} key={kind}>
      <figure className={styles.print} data-capture-key={kind}>
        <div><Image src={"/pattern-library/" + asset.path} unoptimized width={720} height={1080} alt={asset.alt} /></div>
      </figure>
    </div>
  </div>;
}

function watchHistory(notify: () => void) {
  window.addEventListener("popstate", notify);
  return () => window.removeEventListener("popstate", notify);
}

const readBookmark = (): string => typeof history.state?.lighterAbout === "string" ? history.state.lighterAbout : "";
const emptyBookmark = () => "";
const exampleDurationMs = 4500;

export function AboutExperience({ examples }: { examples: readonly AboutExample[] }) {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const bookmark = useSyncExternalStore(watchHistory, readBookmark, emptyBookmark);
  const [savedId, savedKind] = bookmark.split(":");
  const [selectedIndex, setIndex] = useState<number>();
  const [comparison, setKind] = useState<"bad" | "good">();
  const index = selectedIndex ?? Math.max(0, examples.findIndex(item => item.id === savedId));
  const kind = comparison ?? (savedKind === "good" ? "good" : "bad");
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(false);
  const [keyboardReading, setKeyboardReading] = useState(false);
  const [interaction, restartCountdown] = useReducer((n: number) => n + 1, 0);
  const auto = playing ?? !reduced;
  const example = examples[index];
  const isCheckout = example.id === "preselect";
  const detailUrl = "/library/" + example.routeId + (isCheckout ? "?example=checkout" : "");

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReduced(media.matches);
    syncMotion();
    media.addEventListener("change", syncMotion);
    const section = hero.current!;
    let onScreen = false;
    const syncVisibility = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      syncVisibility();
    }, { threshold: 0.15 });
    observer.observe(section);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", syncMotion);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  useEffect(() => {
    if (!auto || !visible || keyboardReading) return;
    const timer = window.setTimeout(() => {
      setKind("bad");
      setIndex((index + 1) % examples.length);
    }, exampleDurationMs);
    return () => window.clearTimeout(timer);
  }, [auto, visible, keyboardReading, interaction, index, examples.length]);

  function selectExample(next: number) {
    setKind("bad");
    setIndex(next);
  }
  const [{ version, wrapped }] = useCheckout();
  const finding = version === "unseen"
    ? "결제 금액을 확인하면 내 선택에 무엇이 담겼는지 알 수 있어요."
    : version === "before" && wrapped
      ? "선물 포장에 이미 체크가 되어 있어 3,000원이 더해졌어요. ‘수정 후’를 눌러 같은 주문을 비교해 보세요."
      : version === "after"
        ? "기본 선택을 풀었어요. 이제 선물 포장을 직접 고를 때만 결제 금액에 3,000원이 더해져요."
        : "선물 포장을 풀면 머그컵 값만 남아요. ‘수정 후’를 눌러 처음부터 직접 고를 수 있는 주문을 확인해 보세요.";

  return (
    <div className={styles.about}>
      <section className={styles.hero} aria-labelledby="about-title" ref={hero} onClickCapture={restartCountdown}>
        <div className={styles.story}>
          <p className={styles.kicker}>다크패턴 체험</p>
          <FlipQuestion lines={example.lines} />
          <p className={styles.lead}>{example.prompt}</p>
          <div className={styles.controls} role="group" aria-label="다크패턴 체험 선택">
            <div className={styles.types}>
              {examples.map((item, i) => <button key={item.id} type="button"
                aria-label={item.group + " 사례 보기"} aria-pressed={index === i}
                onClick={() => selectExample(i)}>{item.group}</button>)}
            </div>
            <button type="button" className={styles.playback}
              aria-label={auto ? "자동 넘김 일시정지" : "자동 넘김 재생"}
              title={auto ? "자동 넘김 일시정지" : "자동 넘김 재생"} onClick={() => setPlaying(!auto)}>
              {auto ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            </button>
          </div>
          <Link className={styles.caseLink} href={detailUrl} onNavigate={event => {
            const capture = stage.current?.querySelector<HTMLElement>("[data-capture-key]");
            if (!capture) return;
            event.preventDefault();
            history.replaceState({ ...history.state, lighterAbout: example.id + ":" + kind }, "");
            startCaptureTransition(detailUrl, [capture], animated => router.push(detailUrl, { scroll: !animated }));
          }}>라이브러리에서 이 유형 보기 <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className={styles.stage} ref={stage}
          onFocusCapture={event => setKeyboardReading(event.target.matches(":focus-visible"))}
          onBlurCapture={() => setKeyboardReading(false)}>
          <div className={styles.guideNote}>
            <span className={guide.dock} data-flight-dock="about" data-flight-look="right" aria-hidden="true" />
            <p>{isCheckout ? finding : example.notes?.[kind]}</p>
          </div>
          <div key={example.id} className={styles.example} data-about-example={example.id}>
            {isCheckout ? <CheckoutDemo placement="about" /> : <Comparison example={example} kind={kind} onCompare={setKind} />}
          </div>
        </div>
      </section>
      <section className={styles.workflow} aria-labelledby="about-workflow">
        <h2 id="about-workflow">Lighter로 검토하는 과정</h2>
        <ol>
          <li><h3>디자인 가져오기</h3><p>웹 프로젝트 ZIP을 올리거나 Figma에서 검토할 프레임을 가져와요.</p></li>
          <li><h3>발견한 위치 확인하기</h3><p>검토 캔버스의 마커를 열어 어떤 선택이 영향을 받는지, 판단 근거와 함께 확인해요.</p></li>
          <li><h3>수정 전후 비교하기</h3><p>ZIP에서 지원되는 수정안은 원본과 비교한 뒤 작업본에 적용해요.</p></li>
        </ol>
      </section>
    </div>
  );
}
