"use client";

import Link from "next/link";
import { ArrowDown, ArrowRight, Folder } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { desktopAreas, desktopGlassMedia, localDay, newGame, playTile, tracks, type DesktopAction, type DesktopRoute } from "./desktop-apps";
import { LandingHeader } from "./landing-header";
import { CrtExplorer } from "./crt-explorer";
import type { Phase, Point } from "./scene";
import styles from "./intro.module.css";

function scrollRange() {
  const root = document.scrollingElement;
  return root ? Math.max(0, root.scrollHeight - root.clientHeight) : 0;
}

const startPath = "/start";

export function Intro({ greetingText, signedIn }: { greetingText: string; signedIn: boolean }) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const greeting = useRef<HTMLParagraphElement>(null);
  const navigating = useRef(false);
  const scene = useRef<ReturnType<typeof import("./scene").mountIntro>>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [route, setRoute] = useState<DesktopRoute>(null);
  const activeApp = useRef<DesktopRoute>(null);
  const [compactOpen, setCompactOpen] = useState(false);
  const [origin, setOrigin] = useState<Point | null>(null);

  function reveal() {
    window.scrollTo({
      top: scrollRange(),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  const showApp = useCallback((next: DesktopRoute) => {
    activeApp.current = next;
    scene.current?.setExplorer(next);
    setRoute(next);
  }, []);

  const dispatch = useCallback((action: DesktopAction) => {
    const current = activeApp.current;
    if (!desktopAreas(current).some(area => area.action === action && !area.disabled)) return;
    if (action === "start") { scene.current?.launch(); return; }
    if (action === "listen" && current?.app === "music") {
      window.open(tracks[current.song].url, "_blank", "noopener,noreferrer");
    } else if (action === "music") {
      showApp({ app: "music", song: localDay(new Date()) % tracks.length });
    } else if (action === "next" && current?.app === "music") {
      showApp({ app: "music", song: (current.song + 1) % tracks.length });
    } else if (action === "arcade" || action === "back") {
      showApp({ app: "arcade" });
    } else if (action === "stars" || action === "pairs") {
      showApp(newGame(action, current?.app === "arcade"));
    } else if (action === "again" && (current?.app === "pairs" || current?.app === "stars")) {
      showApp(newGame(current.app, current.app === "pairs" || current.inArcade));
    } else if (action.startsWith("tile:")) {
      showApp(playTile(current, Number(action.slice(5))));
    } else if (action === "close") showApp(null);
  }, [showApp]);

  useEffect(() => {
    if (route?.app !== "pairs" || route.second === null) return;
    const timer = window.setTimeout(() => {
      if (activeApp.current === route) showApp({ ...route, first: null, second: null });
    }, 850);
    return () => clearTimeout(timer);
  }, [route, showApp]);

  useEffect(() => {
    let active = true;
    const glassMedia = window.matchMedia(desktopGlassMedia);
    const resetDesktop = () => { showApp(null); setCompactOpen(false); };
    glassMedia.addEventListener("change", resetDesktop);
    const watchScroll = () => {
      const range = scrollRange();
      // Layout heights are rounded to CSS pixels, while scrollY can end on a fraction.
      const offset = window.scrollY;
      const atEnd = range > 0 && range - offset <= 1;
      scene.current?.seek(atEnd ? 1 : range ? offset / range : 0);
    };
    window.addEventListener("scroll", watchScroll, { passive: true });
    window.addEventListener("resize", watchScroll);
    void import("./scene").then(({ mountIntro }) => {
      if (!active || !canvas.current || !start.current || !glass.current || !greeting.current) return;
      scene.current = mountIntro({
        canvas: canvas.current, button: start.current, glass: glass.current, greeting: greeting.current,
      }, (next) => {
        if (next !== "ready") { showApp(null); setCompactOpen(false); }
        if (next === "launching") {
          const bounds = start.current?.getBoundingClientRect();
          if (bounds) setOrigin({ x: (bounds.x + bounds.width / 2) / window.innerWidth, y: (bounds.y + bounds.height / 2) / window.innerHeight });
        }
        setPhase(next);
      }, () => {
        if (navigating.current) return;
        navigating.current = true;
        router.push(startPath);
      }, dispatch);
      watchScroll();
    }).catch(() => { if (active) setPhase("fallback"); });
    return () => {
      active = false;
      glassMedia.removeEventListener("change", resetDesktop);
      window.removeEventListener("scroll", watchScroll);
      window.removeEventListener("resize", watchScroll);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [dispatch, router, showApp]);
  const explorerOpen = route !== null;
  const ready = phase === "ready" || phase === "fallback";
  const entrance = phase === "loading" || phase === "idle";

  return (
    <main className={styles.runway} data-phase={phase} aria-label="Lighter 소개">
      <section className={styles.stage} aria-label="로봇과 CRT 인트로">
        {phase === "launching" && <div className={styles.handoff} aria-hidden="true"
          style={{ "--portal-x": `${(origin?.x ?? .5) * 100}%`, "--portal-y": `${(origin?.y ?? .5) * 100}%` } as React.CSSProperties} />}
        <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
        {phase === "fallback" && <span data-landing-poster="" className={styles.offlineRobot} aria-hidden="true" />}
        <p ref={greeting} className={styles.greeting}>{greetingText}</p>
        <div className={styles.navigation}><LandingHeader signedIn={signedIn} /></div>
        <button className={styles.continue} type="button" hidden={!entrance} onClick={reveal}>
          <span>스크롤하여 계속</span>
          <ArrowDown size={14} aria-hidden="true" />
        </button>
        <button
          className={styles.start}
          ref={start}
          type="button"
          data-visible={(ready && !explorerOpen) || phase === "launching"}
          disabled={!ready || explorerOpen}
          onClick={() => {
            if (scene.current) scene.current.launch();
            else if (!navigating.current) { navigating.current = true; setPhase("launching"); router.push(startPath); }
          }}
        >
          프로젝트 시작 <ArrowRight size={13} aria-hidden="true" />
        </button>
        <div ref={glass} className={styles.glass} />
        {ready && <div className={styles.desktopLayer} data-fallback={phase === "fallback"} data-expanded={compactOpen}>
          <button type="button" className={styles.pocketToggle} aria-expanded={compactOpen} aria-controls="crt-apps"
            onClick={() => { if (compactOpen) showApp(null); setCompactOpen(!compactOpen); }}>
            <Folder size={15} aria-hidden="true" /> {compactOpen ? "바탕화면 접기" : "작은 바탕화면"}
          </button>
          <div id="crt-apps" className={styles.apps}>
            <CrtExplorer route={route} onAction={dispatch} onFocusItem={(action) => scene.current?.focusDesktop(action)} />
          </div>
        </div>}
        <span className={styles.srOnly} role="status">
          {phase === "scanning" ? "로봇이 모니터를 스캔하고 있습니다." : ready && !explorerOpen ? "프로젝트 시작 버튼을 사용할 수 있습니다." : ""}
        </span>
      </section>
      <noscript><Link className={styles.noScript} href={startPath}>프로젝트 시작 화면 열기</Link></noscript>
    </main>
  );
}
