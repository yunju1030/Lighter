"use client";

import { Zap } from "lucide-react";
import Link from "next/link";
import { requestRobotFlight, type FlightDestination } from "./flight-source";
import styles from "./landing-header.module.css";

export function LandingHeader({ current = "home" }: { current?: "home" | "about" | "library" }) {
  function depart(href: FlightDestination, event: { preventDefault: () => void }) {
    if (current === "home" && requestRobotFlight(href)) event.preventDefault();
  }

  const logo = <><span className={styles.mark}><Zap size={15} fill="currentColor" strokeWidth={2.2} aria-hidden="true" /></span>Lighter</>;

  return <header className={styles.header}>
    {current === "home"
      ? <h1 className={styles.brand}>{logo}</h1>
      : <Link className={styles.brand} href="/" prefetch={false} aria-label="Lighter 홈">{logo}</Link>}
    <nav className={styles.nav} aria-label="서비스 탐색">
      <Link href="/about" onNavigate={(event) => depart("/about", event)} aria-current={current === "about" ? "page" : undefined} prefetch={current === "home"}>서비스 소개</Link>
      <Link href="/library" onNavigate={(event) => depart("/library", event)} aria-current={current === "library" ? "page" : undefined} prefetch={current === "home"}><span className={styles.libraryPrefix}>다크패턴 </span>라이브러리</Link>
    </nav>
    <Link className={styles.projects} href="/projects" prefetch={false}>내 프로젝트</Link>
  </header>;
}
