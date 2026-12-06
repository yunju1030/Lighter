"use client";

import { Zap } from "lucide-react";
import type { ReactNode } from "react";
import { FlightLink } from "./flight-link";
import styles from "./landing-header.module.css";

type Page = "home" | "about" | "library" | "projects";

export function LandingHeader({ current = "home", accountActions }: { current?: Page; accountActions?: ReactNode }) {
  const logo = <><span className={styles.mark}><Zap size={15} fill="currentColor" strokeWidth={2.2} aria-hidden="true" /></span>Lighter</>;
  return <header className={styles.header}>
    {current === "home"
      ? <h1 className={styles.brand}>{logo}</h1>
      : <FlightLink className={styles.brand} href="/" aria-label="Lighter 홈">{logo}</FlightLink>}
    <nav className={styles.nav} aria-label="서비스 탐색">
      <FlightLink href="/about" aria-current={current === "about" ? "page" : undefined} prefetch>서비스 소개</FlightLink>
      <FlightLink href="/library" aria-current={current === "library" ? "page" : undefined} prefetch><span className={styles.libraryPrefix}>다크패턴 </span>라이브러리</FlightLink>
    </nav>
    <FlightLink className={styles.projects} href="/projects" aria-current={current === "projects" ? "page" : undefined}>마이페이지</FlightLink>
    {accountActions && <nav className={styles.account} aria-label="계정">{accountActions}</nav>}
  </header>;
}
