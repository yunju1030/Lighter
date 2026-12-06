"use client";

import { ArrowRight, ChevronLeft, ChevronRight, FileCode2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { ScreenId } from "../../lib/domain";
import type { SavedProject } from "../../lib/import-project";
import type { Journey } from "../../lib/journey-analysis";
import { previewDocument } from "../../lib/preview-document";
import blocking from "../../lib/projection-blocking.json";
import { wallTransform } from "./wall-transform";
import { useEntryRobots } from "./entry-shell";
import { dismissHandoff, hasProjection, meetProjectionWall, takeProjection } from "./project-projection";
import styles from "./entry.module.css";

const pageSize = 3;

export function FlowProjection({ record, journeys, team, open, openProject }: {
  record: SavedProject;
  journeys: Journey[];
  team: boolean;
  open: (journey: number | null, screen: ScreenId) => void;
  openProject: () => void;
}) {
  const path = usePathname();
  const screens = record.analysis?.graph.screens;
  const [{ selected, offset }, setReel] = useState(() => {
    const saved = typeof window !== "undefined" ? window.history.state?.lighterReel : null;
    const selected: number = saved?.path === path && Number.isInteger(saved.selected) && journeys[saved.selected] ? saved.selected : 0;
    const count = journeys[selected]?.steps.length ?? screens?.length ?? 0;
    const offset: number = saved?.path === path && Number.isInteger(saved.offset) && saved.offset >= 0 &&
      saved.offset % pageSize === 0 && saved.offset < count ? saved.offset : 0;
    return { selected, offset };
  });
  const journey = journeys[selected];
  const allSteps = useMemo(() => journey?.steps ?? (screens ?? []).map(({ id, title, path }) => ({
    screen: id, label: title || path,
  })), [journey, screens]);
  const steps = useMemo(() => allSteps.slice(offset, offset + pageSize), [allSteps, offset]);
  const [animate] = useState(() => hasProjection(path) &&
    matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches);
  const [compiled, setCompiled] = useState<{ steps: typeof steps; pages: (string | null)[] } | null>(null);
  const markup = compiled?.steps === steps ? compiled.pages : undefined;
  const [phase, setPhase] = useState<"waiting" | "aim" | "light" | "done">(animate ? "waiting" : "done");
  const [revealed, setRevealed] = useState(animate ? 0 : pageSize);
  const [attention, setAttention] = useState<number | null>(null);
  const section = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const room = section.current!;
    function fit() {
      const { width, height } = room.getBoundingClientRect();
      const corners = blocking.screen.projected.map(([u, v]) => ({ x: u * width, y: v * height }));
      room.style.setProperty("--first-wall-transform", wallTransform(corners, blocking.screen.width, blocking.screen.height));
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(room);
    return () => observer.disconnect();
  }, []);
  useEntryRobots(section, canvas, "room");

  useEffect(() => {
    if (!animate) dismissHandoff(path);
  }, [animate, path]);

  useEffect(() => {
    let active = true;
    void Promise.all(steps.map(async ({ screen }) => {
      const source = record.analysis?.graph.screens.find(({ id }) => id === screen)?.path;
      if (!source) return null;
      try { return (await previewDocument(record, source, "flow-thumbnail", "")).markup; }
      catch { return null; }
    })).then((pages) => { if (active) setCompiled({ steps, pages }); });
    return () => { active = false; };
  }, [steps, record]);

  useEffect(() => {
    if (phase !== "waiting") return;
    let frame = 0;
    const mounted = performance.now();
    function enter(now: number) {
      const room = section.current;
      if (!room || !wall.current) return;
      // Let the live cast take the shot under cover. A slow GPU can still use the
      // aligned wall and its interactive previews on the static first frame.
      if (!room.hasAttribute("data-room-rendered") && !room.hasAttribute("data-entry-robots-unavailable") && now - mounted < 250) {
        frame = requestAnimationFrame(enter);
        return;
      }
      meetProjectionWall(path, room, wall.current);
      takeProjection(path);
      setPhase("aim");
    }
    frame = requestAnimationFrame(enter);
    return () => cancelAnimationFrame(frame);
  }, [phase, path]);

  useEffect(() => {
    if (phase !== "aim") return;
    const timer = setTimeout(() => setPhase("light"), blocking.timing.lift);
    return () => clearTimeout(timer);
  }, [phase]);

  const count = steps.length;
  useEffect(() => {
    if (phase !== "light" || (count && !markup)) return;
    const timer = setTimeout(() => {
      if (revealed >= count) setPhase("done");
      else { setAttention(revealed); setRevealed(revealed + 1); }
    }, revealed >= count ? blocking.timing.fade : revealed ? blocking.timing.step : blocking.timing.firstPreview);
    return () => clearTimeout(timer);
  }, [count, markup, phase, revealed]);

  function selectSteps(index: number, start: number) {
    takeProjection(path);
    const reel = { selected: index, offset: start };
    window.history.replaceState({ ...window.history.state, lighterReel: { path, ...reel } }, "");
    setReel(reel);
    setRevealed(pageSize);
    setPhase("done");
    setAttention(0);
  }
  const preparing = phase === "waiting" || phase === "aim";
  return <div className={styles.projection} ref={section}
    style={{ "--room-ratio": `${blocking.frame.width} / ${blocking.frame.height}`,
      "--wall-width": `${blocking.screen.width}px`, "--wall-height": `${blocking.screen.height}px` } as CSSProperties}
    data-entry-mode={team ? "projection-team" : "projection-personal"}
    data-room-premiere={animate ? "" : undefined}
    data-room-attention={phase === "aim" || phase === "light" ? Math.min(revealed, Math.max(0, count - 1)) : attention ?? undefined}
    data-entry-aiming={phase === "aim" ? "" : undefined}
    data-entry-preparing={preparing ? "" : undefined}
    data-entry-projecting={phase === "light" ? "" : undefined} data-entry-projection-done={phase === "done" ? "" : undefined}>
    <canvas ref={canvas} className={styles.roomCanvas} aria-hidden="true" />
    <div className={styles.projectionScreen} ref={wall} data-entry-projection-screen inert={preparing}>
      <div className={styles.projectionHeading}>
        <h1>발견한 흐름</h1>
        {allSteps.length > pageSize && <div className={styles.pageTurn}>
          <button type="button" aria-label="이전 단계 보기" disabled={!offset} onClick={() => selectSteps(selected, offset - pageSize)}><ChevronLeft size={17} /></button>
          <span>{offset + 1}–{offset + count} / {allSteps.length}</span>
          <button type="button" aria-label="다음 단계 보기" disabled={offset + count >= allSteps.length} onClick={() => selectSteps(selected, offset + pageSize)}><ChevronRight size={17} /></button>
        </div>}
      </div>
      {journeys.length > 1 && <div className={styles.projectionFlows} role="group" aria-label="미리볼 흐름">
        {journeys.map((flow, index) => <button type="button" key={index}
          aria-pressed={index === selected} onClick={() => selectSteps(index, 0)}>{flow.name}</button>)}
      </div>}
      <div className={styles.projectionStrip}>
        {!steps.length && <p className={styles.projectionEmpty}>확인된 흐름 없음</p>}
        {steps.map(({ screen, label }, index) =>
          <div key={offset + index} className={styles.projectionStep} data-revealed={index < revealed} data-room-preview={index}>
            <div className={styles.projectionFrame}>
              {markup?.[index] ? <iframe title={label + " 미리보기"} sandbox="" referrerPolicy="no-referrer" tabIndex={-1}
                aria-hidden="true" inert srcDoc={markup[index]} /> : <FileCode2 size={28} aria-hidden="true" />}
            </div>
            <button type="button" className={styles.projectionLabel} disabled={index >= revealed}
              onClick={() => { takeProjection(path); open(journey ? selected : null, screen); }}>
              <b>{String(offset + index + 1).padStart(2, "0")}</b>{label}
            </button>
          </div>)}
        <button type="button" className={styles.projectionOverview} onClick={() => { takeProjection(path); openProject(); }}>
          <ArrowRight aria-hidden="true" size={20} /><span>전체 프로젝트 보기</span>
        </button>
      </div>
    </div>
  </div>;
}
