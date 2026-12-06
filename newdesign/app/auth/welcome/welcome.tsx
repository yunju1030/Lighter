"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { claimFirstWelcome } from "./actions";
import styles from "./welcome.module.css";

export function Welcome({ next, accountId }: { next: string; accountId: string }) {
  const router = useRouter();
  const claim = useRef<Promise<boolean> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    // React can re-run an effect before this tab receives its one-time receipt.
    claim.current ??= claimFirstWelcome(accountId);
    void claim.current.then((firstVisit) => {
      if (!active) return;
      if (firstVisit) setReady(true);
      else router.replace(next);
    }, () => { if (active) router.replace(next); });
    return () => { active = false; };
  }, [accountId, next, router]);

  useEffect(() => {
    if (ready) heading.current?.focus({ preventScroll: true });
  }, [ready]);

  if (!ready) return <p role="status" className={styles.wait}>계정을 확인하고 있어요…</p>;

  const hasDestination = next !== "/projects";
  return <section className={styles.card} aria-labelledby="welcome-heading">
    <div className={styles.greeting} aria-hidden="true"><i /><i /><i /><i /></div>
    <h1 id="welcome-heading" ref={heading} tabIndex={-1}>가입을 축하해요!</h1>
    <p>이제 나의 저장소에서 프로젝트를 열고<br />지난 검토를 이어갈 수 있어요.</p>
    <div className={styles.actions}>
      {hasDestination && <Link href={next} replace prefetch={false} className={styles.primary}>
        계속하기 <ArrowRight size={16} aria-hidden="true" />
      </Link>}
      <Link href="/projects" replace prefetch={false} className={hasDestination ? styles.secondary : styles.primary}>
        나의 저장소로 가기 {!hasDestination && <ArrowRight size={16} aria-hidden="true" />}
      </Link>
    </div>
  </section>;
}
