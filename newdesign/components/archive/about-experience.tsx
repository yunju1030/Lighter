"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useCheckout } from "./checkout-order";
import { ArrowRight, Check, Coffee } from "lucide-react";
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

export function AboutExperience() {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const detailUrl = "/library/3?example=checkout";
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
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={styles.story}>
          <p className={styles.kicker}>다크패턴 체험</p>
          <h1 id="about-title">이 유료 옵션은<br />누가 선택했을까요?</h1>
          <p className={styles.lead}>28,000원짜리 머그컵 한 개를 주문해 보세요.</p>
          <Link className={styles.caseLink} href={detailUrl} onNavigate={event => {
            const capture = stage.current?.querySelector<HTMLElement>('[data-capture-key="checkout"]');
            if (!capture) return;
            event.preventDefault();
            startCaptureTransition(detailUrl, [capture], animated => router.push(detailUrl, { scroll: !animated }));
          }}>라이브러리에서 이 유형 보기 <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className={styles.stage} ref={stage}>
          <div className={styles.guideNote}>
            <span className={guide.dock} data-flight-dock="about" data-flight-look="right" aria-hidden="true" />
            <p>{finding}</p>
          </div>
          <CheckoutDemo placement="about" />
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
