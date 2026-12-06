"use client";

import { CircleUserRound, Zap } from "lucide-react";
import { FlightLink } from "../../app/intro/flight-link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { LandingHeader } from "../../app/intro/landing-header";
import styles from "./entry.module.css";
import journey from "./entry-journey.module.css";

export function useEntryRobots(surface: RefObject<HTMLDivElement | null>, canvas: RefObject<HTMLCanvasElement | null>, scene: "entry" | "room" | null = "entry") {
  useEffect(() => {
    const root = surface.current;
    const target = canvas.current;
    if (!root || !target || !scene) return;
    const mountPoint = { root, target };
    const desktop = window.matchMedia("(min-width: 900px)");
    let disposed = false;
    let generation = 0;
    let release: (() => void) | undefined;

    function resize() {
      const current = ++generation;
      delete mountPoint.root.dataset.entryRobotsUnavailable;
      release?.();
      release = undefined;
      if (!desktop.matches) return;
      const load = scene === "room" ? import("./projection-room").then(({ mountProjectionRoom }) => mountProjectionRoom) :
        import("./entry-robots").then(({ mountEntryRobots }) => mountEntryRobots);
      void load.then((mount) => {
        if (!disposed && current === generation) release = mount(mountPoint.root, mountPoint.target);
      }).catch((error) => {
        if (!disposed && current === generation) mountPoint.root.dataset.entryRobotsUnavailable = "";
        console.warn("Lighter entry robots could not start.", error);
      });
    }

    resize();
    desktop.addEventListener("change", resize);
    return () => {
      disposed = true;
      desktop.removeEventListener("change", resize);
      release?.();
    };
  }, [surface, canvas, scene]);
}

export function EntryShell({ children, accountActions }: { children: ReactNode; accountActions: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const cut = useRef<{ link: HTMLAnchorElement; from: DOMRect; timer: number; recovery: number } | null>(null);
  const showEntryCast = path !== "/projects" && path !== "/start";
  useEntryRobots(surface, canvas, showEntryCast ? "entry" : null);

  useLayoutEffect(() => {
    const transition = cut.current;
    if (!transition) return;
    window.clearTimeout(transition.timer);
    window.clearTimeout(transition.recovery);
    const root = surface.current!;
    delete root.dataset.entryCut;
    delete transition.link.dataset.entryChosen;
    cut.current = null;
    const target = root.querySelector("[data-entry-destination], [data-entry-drop]");
    if (!target || !light.current) return;
    const to = target.getBoundingClientRect();
    const box = (rect: DOMRect) => ({
      left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px",
    });
    light.current.getAnimations().forEach((animation) => animation.cancel());
    light.current.animate([{ ...box(transition.from), opacity: .6 }, { ...box(to), opacity: 0 }], {
      duration: 310, easing: "cubic-bezier(.24,.7,.28,1)",
    });
  }, [path]);

  useEffect(() => () => {
    if (cut.current) {
      window.clearTimeout(cut.current.timer);
      window.clearTimeout(cut.current.recovery);
    }
  }, []);

  function choose(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        !window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-entry-gaze-card]") : null;
    if (!link) return;
    const next = new URL(link.href);
    if (next.pathname === path) return;
    event.preventDefault();
    if (cut.current) return;
    const root = surface.current!;
    link.dataset.entryChosen = "";
    root.dataset.entryCut = path === "/teams" && next.pathname === "/teams/join" ? "content" : "reframe";
    cut.current = {
      link, from: link.getBoundingClientRect(),
      timer: window.setTimeout(() => router.push(next.pathname + next.search + next.hash), 95),
      recovery: window.setTimeout(() => {
        delete root.dataset.entryCut;
        delete link.dataset.entryChosen;
        cut.current = null;
      }, 2000),
    };
  }

  return <div className={styles.surface + " " + journey.shell} ref={surface} onClickCapture={choose}>
    {path === "/projects" ? <LandingHeader current="projects" accountActions={accountActions} /> : <header className={styles.header}>
      <FlightLink href="/" prefetch={false} className={styles.brand}>
        <span><Zap size={17} fill="currentColor" aria-hidden="true" /></span>
        Lighter
      </FlightLink>
      {accountActions && <nav className={styles.accountNav} aria-label="계정">
        <FlightLink href="/projects"><CircleUserRound size={17} aria-hidden="true" />나의 저장소</FlightLink>
        {accountActions}
      </nav>}
    </header>}
    {children}
    <div className={journey.light} ref={light} aria-hidden="true" />
    {showEntryCast && <canvas ref={canvas} className={styles.robots} aria-hidden="true" />}
  </div>;
}
