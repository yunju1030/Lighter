"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { landingRobotFrame, type FlightDestination, type FlightSource } from "./flight-source";
import type { createFlightModel, FlightPose } from "./flight-model";
import styles from "./flight.module.css";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Point = { x: number; y: number; size: number };
type Model = Awaited<ReturnType<typeof createFlightModel>>;
type Trip = {
  href: FlightDestination; start: Point; source?: FlightSource; plate?: HTMLCanvasElement;
  started: number; clock: number; lastTick: number; navigated: boolean; commit?: { clock: number; progress: number; speed: number };
};

function isArchive(path: string) {
  return path === "/about" || path === "/library" || path.startsWith("/library/");
}

function arrivalBox(dock?: HTMLElement | null): Point | undefined {
  if (!dock?.isConnected) return;
  const rect = dock.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: Math.min(rect.width, rect.height) * 1.28 };
}

export function ArchiveFlightHost() {
  const path = usePathname();
  const router = useRouter();
  const mount = useRef<HTMLDivElement>(null);
  const route = useRef(path);
  const onRoute = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => { route.current = path; onRoute.current?.(); }, [path]);

  useEffect(() => {
    const host = mount.current!;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let live = true;
    let frame = 0;
    let token = 0;
    let model: Model | undefined;
    let loading: Promise<void> | undefined;
    let avatar: HTMLCanvasElement | undefined;
    let fallback = false;
    let pending = false;
    let trip: Trip | undefined;
    let dock: HTMLElement | null = null;
    let cueAt = -Infinity;
    let lastPoint: Point | undefined;
    let guide: { from: Point; started: number } | undefined;
    let activePath = route.current;
    let lastPaint = 0;
    let previousSize = 0;
    let visible = true;
    const pose: FlightPose = { sourceMix: 0, heading: -.32, gaze: -.2, bank: 0, pitch: .06, blink: 0 };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    const arrival = new MutationObserver(() => {
      updateDock();
      if (dock) { arrival.disconnect(); void ensureModel().then(wake); }
    });

    function wake() {
      if (live && !frame && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function updateDock() {
      const next = Array.from(document.querySelectorAll<HTMLElement>("[data-flight-dock]")).find(el => !!el.getClientRects().length) ?? null;
      if (next !== dock) {
        observer.disconnect();
        dock = next;
        visible = true;
        if (dock) observer.observe(dock);
      }
    }

    function ensureModel(source?: FlightSource) {
      if (loading) return loading;
      const generation = ++token;
      const canvas = document.createElement("canvas");
      canvas.className = styles.avatar;
      avatar = canvas;
      host.appendChild(canvas);
      loading = import("./flight-model").then(mod => mod.createFlightModel(canvas, source)).then((pilot) => {
        if (!live || generation !== token) { pilot.dispose(); return; }
        model = pilot;
        if (source) {
          pilot.render({ heading: 0, bank: 0, pitch: 0, gaze: 0, blink: 0, sourceMix: 1 }, source.size, source);
        }
      }).catch(() => {
        if (live && generation === token) { fallback = true; canvas.classList.add(styles.poster); }
      }).finally(wake);
      return loading;
    }

    function clearTrip() {
      trip?.plate?.remove();
      trip?.source?.restore();
      trip = undefined;
      pending = false;
      host.removeAttribute("data-flying");
    }

    function release() {
      clearTrip();
      ++token;
      model?.dispose();
      model = loading = undefined;
      avatar?.remove();
      avatar = undefined;
      previousSize = 0;
      lastPoint = guide = undefined;
      fallback = false;
      observer.disconnect();
      arrival.disconnect();
      dock = null;
      cancelAnimationFrame(frame);
      frame = 0;
    }

    function paint(point: Point, blur: number) {
      if (!avatar) return;
      const dx = point.x - (lastPoint?.x ?? point.x);
      const dy = point.y - (lastPoint?.y ?? point.y);
      const travelled = Math.hypot(dx, dy);
      lastPoint = point;
      avatar.hidden = false;
      if (point.size !== previousSize) {
        avatar.style.width = avatar.style.height = point.size + "px";
        previousSize = point.size;
      }
      avatar.style.transform = `translate3d(${point.x - point.size / 2}px,${point.y - point.size / 2}px,0)` +
        (fallback ? ` rotate(${-pose.bank}rad)` : "");
      avatar.style.filter = blur > .15 && travelled > 1
        ? `drop-shadow(${-3 * blur * dx / travelled}px ${-3 * blur * dy / travelled}px 1px #7295ae66) blur(${blur * .45}px)`
        : "";
      if (model) model.render(pose, point.size, trip?.source);
    }

    function draw(now: number) {
      frame = 0;
      if (!avatar || (!model && !fallback)) return;
      if (!dock?.isConnected || !dock.getClientRects().length) updateDock();
      const target = arrivalBox(dock);
      const reduced = media.matches;
      let location: Point;
      if (trip) {
        const t = trip;
        const time = now - t.started;
        // Resume a dropped frame along the path instead of visibly snapping to wall-clock time.
        t.clock += Math.max(0, Math.min(34, now - t.lastTick));
        t.lastTick = now;
        const duration = reduced ? 130 : 625;
        if (!t.navigated && time >= (reduced ? 0 : 82)) {
          t.navigated = true;
          router.push(t.href);
        }
        const timeFraction = t.clock / duration;
        // On a slow route, decelerate continuously while keeping the photographed landing visible.
        const waitingSpeed = Math.exp(-Math.max(0, timeFraction - .32) / .18);
        const waitingProgress = timeFraction < .32 ? timeFraction : .32 + .18 * (1 - waitingSpeed);
        if (route.current === t.href && target && !t.commit) {
          t.commit = { clock: t.clock, progress: waitingProgress, speed: waitingSpeed };
        }
        const elapsed = t.commit ? (t.clock - t.commit.clock) / duration : 0;
        const progress = t.commit
          ? clamp(t.commit.progress + elapsed - (1 - t.commit.speed) * .10 * (1 - Math.exp(-elapsed / .10)))
          : waitingProgress;
        // Ease the provisional aim into the measured dock once Next commits the destination.
        const align = target && t.commit ? (reduced ? 1 : smooth(elapsed * duration / 130)) : 0;
        const end = {
          x: mix(innerWidth * .805, target?.x ?? 0, align),
          y: mix(innerHeight * .33, target?.y ?? 0, align),
          size: mix(96, target?.size ?? 0, align),
        };
        const dx = end.x - t.start.x;
        const direction = dx < 0 ? -1 : 1;
        const distance = smooth((progress - .13) / .87);
        const arc = 4 * distance * (1 - distance);
        const lift = Math.min(105, Math.max(28, Math.abs(dx) * .22));
        const speed = Math.sin(Math.PI * distance);
        location = reduced ? (progress < .55 ? t.start : end) : {
          x: mix(t.start.x, end.x, distance),
          y: mix(t.start.y, end.y, distance) - arc * lift,
          size: mix(t.start.size, end.size, distance),
        };
        pose.sourceMix = 1 - smooth((progress - .06) / .29);
        pose.gaze = reduced ? 0 : direction * Math.sin(Math.PI * smooth(progress / .88));
        pose.heading = mix(direction * .9, -.32, smooth((progress - .52) / .48));
        pose.pitch = mix(-.16, .06, distance);
        pose.bank = reduced ? 0 : -direction * (.23 * Math.sin(Math.PI * smooth(progress / .82)));
        pose.blink = 0;
        const blur = reduced ? 0 : Math.max(0, speed - .76) * 3;
        if (t.plate) {
          const follow = smooth((progress - .26) / .87);
          const cameraX = dx * follow;
          const cameraY = (end.y - t.start.y) * follow - 4 * follow * (1 - follow) * lift;
          t.plate.style.transform = reduced ? "" : `translate3d(${-cameraX * .022}px,${-cameraY * .022}px,0) scale(${1 + .026 * follow})`;
          t.plate.style.opacity = String(1 - (!t.commit ? 0 : smooth((progress - .38) / .44)));
        }
        avatar.style.opacity = reduced ? String(Math.abs(progress * 2 - 1)) : "1";
        paint(location, blur);
        if (progress >= 1 || (time > 8000 && (route.current !== t.href || !target))) clearTrip();
        wake();
      } else {
        if (!isArchive(route.current) || !target || !visible) { avatar.hidden = true; return; }
        if (now - lastPaint < 32 && !reduced) { wake(); return; }
        const cue = reduced ? 0 : Math.max(0, Math.sin(Math.PI * clamp((now - cueAt) / 430)));
        location = { ...target, y: target.y + (reduced ? 0 : Math.sin(now / 900) * 1.6) };
        if (guide) {
          const glide = reduced ? 1 : smooth((now - guide.started) / 300);
          location.x = mix(guide.from.x, location.x, glide);
          location.y = mix(guide.from.y, location.y, glide) - Math.sin(Math.PI * glide) * 12;
          location.size = mix(guide.from.size, location.size, glide);
          if (glide >= 1) guide = undefined;
        }
        pose.sourceMix = 0;
        pose.pitch = .06 + cue * .12;
        pose.heading = -.32 + cue * .52;
        pose.gaze = -.20 + cue * .77;
        pose.bank = cue * -.07;
        pose.blink = reduced ? 0 : Math.max(0, 1 - Math.abs((now % 4680) - 3400) / 80);
        avatar.style.opacity = "1";
        paint(location, 0);
        lastPaint = now;
        if (!reduced) wake();
      }
    }

    function archiveReady() {
      if (activePath === "/about" && route.current.startsWith("/library/") && lastPoint) {
        guide = { from: lastPoint, started: performance.now() };
        cueAt = performance.now() - 80;
      }
      activePath = route.current;
      if (!isArchive(route.current)) {
        if (route.current !== "/" || !pending) release();
        return;
      }
      if (trip && route.current !== trip.href) clearTrip();
      if (trip?.plate && trip.plate.parentElement !== host) host.prepend(trip.plate);
      updateDock();
      if (dock || trip) void ensureModel().then(wake);
      if (!dock) arrival.observe(document.body, { childList: true, subtree: true });
      else arrival.disconnect();
      wake();
    }

    function warm(event: Event) {
      if (route.current !== "/" || !(event.target instanceof Element) ||
          !event.target.closest('a[href="/about"], a[href="/library"]')) return;
      const source = landingRobotFrame();
      if (source) void ensureModel(source);
      else void import("./flight-model").catch(() => {});
    }

    function depart(event: Event) {
      if (route.current !== "/") return;
      event.preventDefault();
      if (pending) return;
      pending = true;
      const href = (event as CustomEvent<FlightDestination>).detail;
      router.prefetch(href);
      const source = landingRobotFrame();
      const ready = ensureModel(source);
      const generation = token;
      void ready.then(() => {
        if (!live || generation !== token || !pending || route.current !== "/") return;
        const latest = landingRobotFrame();
        const start = latest ?? { x: innerWidth / 2, y: innerHeight / 2, size: 110 };
        const plate = latest?.transfer();
        if (plate) plate.className = styles.plate;
        host.dataset.flying = href;
        const now = performance.now();
        trip = { href, source: latest, start, plate, started: now, clock: 0, lastTick: now, navigated: false };
        cancelAnimationFrame(frame);
        draw(performance.now());
      });
    }

    function cue(event: Event) {
      if (route.current === "/about" && (event.target as Element | null)?.closest('a[href^="/library/"]')) {
        cueAt = performance.now(); wake();
      }
    }
    function pop() { clearTrip(); }
    function layoutChange() { lastPaint = 0; wake(); }
    onRoute.current = archiveReady;
    archiveReady();
    window.addEventListener("lighter:archive-flight", depart);
    window.addEventListener("popstate", pop);
    window.addEventListener("resize", layoutChange);
    window.addEventListener("scroll", layoutChange, { passive: true, capture: true });
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("click", cue, true);
    document.addEventListener("pointerover", warm);
    document.addEventListener("focusin", warm);
    media.addEventListener("change", layoutChange);
    return () => {
      live = false;
      onRoute.current = undefined;
      release();
      window.removeEventListener("lighter:archive-flight", depart);
      window.removeEventListener("popstate", pop);
      window.removeEventListener("resize", layoutChange);
      window.removeEventListener("scroll", layoutChange, true);
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("click", cue, true);
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("focusin", warm);
      media.removeEventListener("change", layoutChange);
    };
  }, [router]);
  return <div ref={mount} className={styles.host} aria-hidden="true" data-archive-pilot="" />;
}
