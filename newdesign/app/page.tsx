import type { Metadata } from "next";
import Link from "next/link";
import { CaveBackdrop } from "./landing/cave-backdrop";
import styles from "./landing/landing.module.css";

export const metadata: Metadata = {
  title: "Lighter — 선택을 비추다",
  description: "어둠 속에서 다크패턴을 발견하고, 더 투명한 선택을 설계하세요.",
};

export default function Home() {
  return (
    <main className={styles.journey} id="lighter-cave">
      <CaveBackdrop />
      <div className={styles.layers}>
        <section className={`${styles.panel} ${styles.entrance}`} aria-labelledby="entrance-title">
          <header className={styles.header}>
            <span className={styles.brand}>
              <span className={styles.brandMark} aria-hidden />
              LIGHTER
            </span>
            <Link className={styles.skip} href="/start">프로젝트 바로 시작</Link>
          </header>

          <div className={styles.entranceCopy}>
            <h1 id="entrance-title">어둠 속,<br /><span>선택을 비추다.</span></h1>
            <p>웹 속 다크패턴을 발견하는 새로운 시선.</p>
          </div>

          <div className={styles.controls}>
            <span className={styles.lightHint}>
              <span className={styles.ember} aria-hidden />
              <span className={styles.mouseHint}>마우스를 움직여 길을 비추세요</span>
              <span className={styles.touchHint}>스크롤하면 빛이 길을 비춥니다</span>
              <span className={styles.stillHint}>아래로 내려 동굴을 살펴보세요</span>
            </span>
            <a className={styles.scroll} href="#passage">
              <span className={styles.scrollTrack} aria-hidden />
              스크롤로 탐험
            </a>
          </div>
        </section>

        <section className={`${styles.panel} ${styles.passage}`} id="passage" aria-label="좁아지는 통로">
          <p className={styles.line}>가입은 쉬운데, 해지는 왜 이렇게 어렵죠?</p>
        </section>
        <section className={`${styles.panel} ${styles.passage}`} aria-label="동굴 안쪽">
          <p className={styles.line}>내가 고른 걸까요, 고르도록 설계된 걸까요?</p>
          <p className={styles.srOnly}>오른쪽 벽화의 해지 버튼을 비추면 박쥐가 날아가고, 해지에 성공해 기뻐하는 사람들이 나타납니다.</p>
        </section>

        <section className={`${styles.panel} ${styles.reveal}`} aria-labelledby="reveal-title">
          <div className={styles.revealAction}>
            <h2 id="reveal-title" className={styles.srOnly}>LIGHTER</h2>
            <Link className={styles.start} href="/start">시작하기</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
