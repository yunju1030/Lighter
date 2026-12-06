"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { landingRobotFrame, type FlightDestination, type FlightSource } from "./flight-source";
import type { createFlightModel, FlightPose } from "./flight-model";
import { beginContentHandoff } from "./content-handoff";
import styles from "./flight.module.css";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Point = { x: number; y: number; size: number };
type Model = Awaited<ReturnType<typeof createFlightModel>>;
type Trip = {
  href: string; from: string; start: Point; source?: FlightSource; plate?: HTMLCanvasElement;
  heading: number; homeTarget?: FlightSource; content?: ReturnType<typeof beginContentHandoff>;
  started: number; clock: number; lastTick: number; navigated: boolean; commit?: { clock: number; progress: number };
};

function hasPilot(path: string) {
  return path === "/projects" || path === "/start" || path === "/about" || path === "/library" || path.startsWith("/library/");
}

function arrivalBox(dock?: HTMLElement | null): Point | undefined {
  if (!dock?.isConnected) return;
  const rect = dock.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: Math.min(rect.width, rect.height) * (dock.hasAttribute("data-landing-poster") ? 1 : 1.28) };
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
    let requested: string | undefined;
    let request = 0;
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
      canvas.setAttribute("aria-hidden", "true");
      avatar = canvas;
      canvas.classList.add(styles.poster);
      fallback = true;
      host.appendChild(canvas);
      loading = import("./flight-model").then(mod => mod.createFlightModel(canvas, source)).then((pilot) => {
        if (!live || generation !== token) { pilot.dispose(); return; }
        model = pilot;
        fallback = false;
        canvas.classList.remove(styles.poster);
        if (source) {
          pilot.render({ heading: 0, bank: 0, pitch: 0, gaze: 0, blink: 0, sourceMix: 1 }, source.size, source);
        }
      }).catch(() => {
        if (live && generation === token) { fallback = true; canvas.classList.add(styles.poster); }
      }).finally(wake);
      return loading;
    }

    function clearTrip() {
      ++request;
      delete document.documentElement.dataset.robotDestination;
      trip?.plate?.remove();
      trip?.content?.cancel();
      trip?.source?.restore();
      trip?.homeTarget?.restore();
      trip = undefined;
      requested = undefined;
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

    function seatedPoint(): Point | undefined {
      if (!avatar?.isConnected || avatar.hidden || avatar.parentElement !== dock) return;
      const rect = avatar.getBoundingClientRect();
      if (rect.width) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width };
    }

    function paint(point: Point, blur: number, seat?: HTMLElement | null, bob = 0) {
      if (!avatar) return;
      const layer = seat ?? host;
      if (avatar.parentElement !== layer) layer.appendChild(avatar);
      avatar.classList.toggle(styles.docked, !!seat);
      const dx = point.x - (lastPoint?.x ?? point.x);
      const dy = point.y - (lastPoint?.y ?? point.y);
      const travelled = Math.hypot(dx, dy);
      lastPoint = point;
      avatar.hidden = false;
      if (point.size !== previousSize) {
        avatar.style.width = avatar.style.height = point.size + "px";
        previousSize = point.size;
      }
      const position = seat ? `translate3d(-50%,calc(-50% + ${bob}px),0)` :
        `translate3d(${point.x - point.size / 2}px,${point.y - point.size / 2}px,0)`;
      avatar.style.transform = position +
        (fallback ? ` rotate(${-pose.bank}rad)` : "");
      avatar.style.filter = blur > .15 && travelled > 1
        ? `drop-shadow(${-3 * blur * dx / travelled}px ${-3 * blur * dy / travelled}px 1px #7295ae66) blur(${blur * .45}px)`
        : "";
      if (model) model.render(pose, point.size, trip?.source ?? trip?.homeTarget);
    }

    function draw(now: number) {
      frame = 0;
      if (!avatar || (!model && !fallback)) return;
      if (hasPilot(route.current) && (!dock?.isConnected || !dock.getClientRects().length)) updateDock();
      const homeTarget = route.current === "/" && trip?.href === "/" ? landingRobotFrame() : undefined;
      const poster = route.current === "/" && trip?.href === "/" && !homeTarget
        ? document.querySelector<HTMLElement>("[data-landing-poster]") : null;
      const target = route.current === "/" ? (homeTarget ?? arrivalBox(poster)) : arrivalBox(dock);
      const look = dock?.dataset.flightLook === "right" ? 1 : -1;
      const reduced = media.matches;
      let location: Point;
      if (trip) {
        const t = trip;
        const time = now - t.started;
        // Resume a dropped frame along the path instead of visibly snapping to wall-clock time.
        t.clock += Math.max(0, Math.min(34, now - t.lastTick));
        t.lastTick = now;
        const duration = reduced ? 130 : t.from === "/" || t.href === "/" ? 625 : 500;
        if (!t.navigated && time >= (reduced ? 0 : 82)) {
          t.navigated = true;
          router.push(t.href);
        }
        const timeFraction = t.clock / duration;
        // Anticipate the turn on the source page. Wait for the real landing pad before travelling.
        const waitingProgress = timeFraction < .09 ? timeFraction : .09 + .04 * (1 - Math.exp(-Math.max(0, timeFraction - .09) / .04));
        if (route.current === t.href) {
          if (homeTarget) t.homeTarget = homeTarget;
          if (target && !t.commit) t.commit = { clock: t.clock, progress: waitingProgress };
        }
        const remaining = t.commit ? Math.max(duration * .62, duration - t.commit.clock) : duration;
        const progress = t.commit
          ? mix(t.commit.progress, 1, clamp((t.clock - t.commit.clock) / remaining))
          : waitingProgress;
        const end = t.commit && target ? target : {
          x: innerWidth * (t.href === "/" ? .5 : t.href === "/projects" ? .25 : .70),
          y: innerHeight * .45, size: 90,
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
        const settle = smooth((progress - .52) / .48);
        const turn = smooth((progress - .035) / .35);
        const aim = homeTarget ? 0 : look * .37;
        pose.sourceMix = t.source ? 1 - smooth((progress - .06) / .29) : homeTarget ? settle : 0;
        pose.gaze = reduced ? 0 : direction * Math.sin(Math.PI * smooth(progress / .88)) + aim * settle;
        pose.heading = mix(mix(t.heading, direction * .90, turn), aim, settle);
        pose.pitch = mix(-.14 * turn, .045, distance);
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
        if (progress >= 1 || (time > 8000 && (route.current !== t.href || !target))) {
          if (!hasPilot(route.current)) { release(); return; }
          clearTrip();
        }
        wake();
      } else {
        if (!hasPilot(route.current) || !target) { avatar.hidden = true; return; }
        // Keep the last rendered frame in the document as it scrolls out and back in.
        if (!visible && !guide && avatar.parentElement === dock) return;
        if (now - lastPaint < 32 && !reduced) { wake(); return; }
        const cue = reduced ? 0 : Math.max(0, Math.sin(Math.PI * clamp((now - cueAt) / 430)));
        const bob = reduced ? 0 : Math.sin(now / 900) * 1.6;
        location = { ...target, y: target.y + bob };
        if (guide) {
          const glide = reduced ? 1 : smooth((now - guide.started) / 300);
          location.x = mix(guide.from.x, location.x, glide);
          location.y = mix(guide.from.y, location.y, glide) - Math.sin(Math.PI * glide) * 12;
          location.size = mix(guide.from.size, location.size, glide);
          if (glide >= 1) guide = undefined;
        }
        pose.sourceMix = 0;
        if (route.current === "/start") {
          const card = reduced ? null : document.querySelector("[data-entry-gaze-card]:is(:hover, :focus-visible)")?.getBoundingClientRect();
          const aim = card ? Math.max(-1, Math.min(1, (card.left + card.width / 2 - target.x) / 400)) : .12;
          const dt = Math.min(.12, (now - lastPaint) / 1000);
          pose.gaze = mix(pose.gaze, aim, reduced ? 1 : 1 - Math.exp(-15 * dt));
          pose.heading = mix(pose.heading, pose.gaze * .42, reduced ? 1 : 1 - Math.exp(-4.6 * dt));
          pose.pitch = mix(pose.pitch, card ? .21 : .06, reduced ? 1 : 1 - Math.exp(-5 * dt));
        } else {
          pose.pitch = .06 + cue * .12;
          pose.heading = look * (.37 + cue * .20);
          pose.gaze = look * (.30 + cue * .35);
        }
        pose.bank = cue * -.07;
        pose.blink = reduced ? 0 : Math.max(0, 1 - Math.abs((now % 4680) - 3400) / 80);
        avatar.style.opacity = "1";
        paint(location, 0, guide ? null : dock, bob);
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
      if (trip && route.current !== trip.href && route.current !== trip.from) clearTrip();
      if (trip && route.current === trip.href) trip.content?.arrive();
      if (trip?.plate && route.current === trip.href && trip.plate.parentElement !== host) host.prepend(trip.plate);
      if (!hasPilot(route.current)) {
        if (!trip) release();
        else { observer.disconnect(); dock = null; wake(); }
        return;
      }
      updateDock();
      if (dock || trip) void ensureModel().then(wake);
      if (!dock) arrival.observe(document.body, { childList: true, subtree: true });
      else arrival.disconnect();
      wake();
    }

    function warm(event: Event) {
      if (route.current !== "/" || !(event.target instanceof Element) ||
          !event.target.closest('a[href="/about"], a[href="/library"], a[href="/projects"]')) return;
      const source = landingRobotFrame();
      if (source) void ensureModel(source);
      else void import("./flight-model").catch(() => {});
    }

    function depart(event: Event) {
      const from = route.current;
      const href = (event as CustomEvent<FlightDestination>).detail;
      if (from !== "/" && !hasPilot(from)) return;
      if (from === href) {
        if (requested && requested !== href) {
          event.preventDefault();
          const undoNavigation = trip?.navigated;
          clearTrip();
          if (undoNavigation) router.replace(href, { scroll: false });
          wake();
        }
        return;
      }
      event.preventDefault();
      startTravel(from, href, false);
    }

    function startTravel(from: string, href: string, historyTraversal: boolean) {
      if (requested === href) return;
      const interrupted = trip ? lastPoint : undefined;
      const supersede = !!trip?.navigated && route.current !== trip.href;
      if (requested) clearTrip();
      requested = href;
      const revision = ++request;
      if (!historyTraversal) router.prefetch(href);
      const source = from === "/" ? landingRobotFrame() : undefined;
      const ready = ensureModel(source);
      function begin() {
        if (!live || revision !== request || requested !== href || trip || route.current !== from) return;
        const latest = from === "/" ? landingRobotFrame() : undefined;
        const fallbackPoster = from === "/" ? document.querySelector<HTMLElement>("[data-landing-poster]") : null;
        const start = interrupted ?? latest ?? (from === "/" ? arrivalBox(fallbackPoster) : seatedPoint() ?? arrivalBox(dock) ?? lastPoint)
          ?? { x: innerWidth / 2, y: innerHeight / 2, size: 110 };
        const plate = latest?.transfer();
        if (plate) plate.className = styles.plate;
        // Lift the live canvas out before the page takes its departure snapshot.
        if (avatar && avatar.parentElement !== host) host.appendChild(avatar);
        const content = from === "/" ? undefined : beginContentHandoff();
        host.dataset.flying = document.documentElement.dataset.robotDestination = href;
        const now = performance.now();
        trip = { href, from, heading: pose.heading, source: latest, start, plate, content, started: now, clock: 0, lastTick: now, navigated: historyTraversal || supersede };
        if (supersede) router.push(href);
        cancelAnimationFrame(frame);
        draw(now);
      }
      if (model || historyTraversal) begin();
      else {
        // Navigating must still work if the WebGL module or robot asset is slow.
        const timer = window.setTimeout(begin, 140);
        void ready.then(() => { clearTimeout(timer); begin(); });
      }
    }

    function cue(event: Event) {
      if (route.current === "/about" && (event.target as Element | null)?.closest('a[href^="/library/"]')) {
        lastPoint = seatedPoint() ?? lastPoint;
        cueAt = performance.now(); wake();
      }
    }
    function pop() {
      if (requested) { clearTrip(); wake(); return; }
      const from = route.current;
      const to = window.location.pathname;
      // Lists/filters and individual cases restore their own capture and scroll state.
      const section = (p: string) => /^\/library(?:\/[a-z-]+)?$/.test(p) ? "/library" :
        p === "/" || p === "/about" || p === "/projects" || p === "/start" ? p : undefined;
      if (section(from) && section(to) && section(from) !== section(to)) startTravel(from, to, true);
    }
    function layoutChange() { lastPaint = 0; wake(); }
    onRoute.current = archiveReady;
    archiveReady();
    window.addEventListener("lighter:archive-flight", depart);
    window.addEventListener("popstate", pop, true);
    window.addEventListener("resize", layoutChange);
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
      window.removeEventListener("popstate", pop, true);
      window.removeEventListener("resize", layoutChange);
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("click", cue, true);
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("focusin", warm);
      media.removeEventListener("change", layoutChange);
    };
  }, [router]);
  return <div ref={mount} className={styles.host} aria-hidden="true" data-archive-pilot="" />;
}
