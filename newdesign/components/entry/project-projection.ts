import { preload } from "react-dom";
import blocking from "../../lib/projection-blocking.json";
import styles from "./projection-handoff.module.css";

let nextProject: string | undefined;
let handoff: { path: string; layer: HTMLDivElement; matte: HTMLDivElement; light: HTMLDivElement; clear: () => void } | undefined;

export function hasProjection(path: string) {
  return nextProject === path;
}

export function takeProjection(path: string) {
  if (!hasProjection(path)) return false;
  nextProject = undefined;
  return true;
}

function polygon(points: number[][]) {
  return "polygon(" + points.map(([x, y]) => x + "px " + y + "px").join(",") + ")";
}

export function prepareProjection(team: boolean) {
  preload("/projection/loader-robot.webp", { as: "image" });
  if (!matchMedia("(min-width: 900px)").matches) return;
  const plate = "/projection/room-" + (team ? "team" : "personal");
  preload(plate + ".webp", { as: "image" });
  preload(plate + "-lit.webp", { as: "image" });
  void import("./projection-room").catch(() => {});
}

export function enterProjection(path: string, surface: HTMLElement | null, message: string, navigate: (path: string) => void) {
  handoff?.clear();
  nextProject = path;
  prepareProjection(path.startsWith("/teams/"));
  if (!surface?.offsetHeight || !matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches) {
    navigate(path);
    return;
  }

  const from = location.pathname;
  const { left, top, right, bottom } = surface.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = styles.handoff;
  layer.dataset.uploadHandoff = "";
  layer.setAttribute("aria-hidden", "true");
  const matte = document.createElement("div");
  matte.className = styles.matte;
  const light = document.createElement("div");
  light.className = styles.light;
  const source = [[left, top], [right, top], [right, bottom], [left, bottom]];
  light.style.clipPath = polygon(source);
  const sweep = surface.querySelector<HTMLElement>("[data-full]");
  if (sweep) {
    const lastY = Math.max(top, Math.min(bottom, sweep.getBoundingClientRect().top));
    const trace = document.createElement("i");
    trace.className = styles.afterglow;
    trace.style.cssText = `top:${lastY}px;left:${left}px;width:${right - left}px`;
    light.append(trace);
    trace.animate([{ transform: "translateY(0)", opacity: .8 },
      { transform: `translateY(${bottom - lastY}px)`, opacity: 0 }],
    { duration: 220, fill: "forwards", easing: "ease-out" });
  }
  const receipt = document.createElement("div");
  receipt.className = styles.receipt;
  const signal = document.createElement("span");
  signal.className = styles.signal;
  signal.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  receipt.append(signal, label);
  layer.append(matte, light, receipt);
  document.body.append(layer);

  const ratio = blocking.frame.width / blocking.frame.height;
  const stageWidth = Math.min(innerWidth, 1640, Math.max(1, innerHeight - 60) * ratio);
  const stageLeft = (innerWidth - stageWidth) / 2;
  const expected = blocking.screen.projected.map(([x, y]) => [stageLeft + x * stageWidth, 60 + y * stageWidth / ratio]);
  const center = (axis: number) => expected.reduce((sum, point) => sum + point[axis] / expected.length, 0);
  receipt.style.left = center(0) + "px";
  receipt.style.top = center(1) + "px";
  light.animate([{ clipPath: polygon(source), opacity: .2 }, { clipPath: polygon(expected), opacity: 1 }],
    { duration: 680, easing: "cubic-bezier(.25,.63,.25,1)", fill: "forwards" });

  // Route loading, IndexedDB and a team's shared snapshot can each outlast the
  // dissolve. Follow the mounted destination instead of expiring the light on a timer.
  const destination = new MutationObserver(() => {
    if (location.pathname !== from && location.pathname !== path) { cancel(); return; }
    const waiting = document.querySelector<HTMLElement>("[data-project-wait]");
    // The destination's status takes over screen-reader announcements once mounted.
    layer.setAttribute("aria-hidden", String(!!waiting || layer.hasAttribute("data-arrived")));
    if (waiting?.textContent && waiting.textContent !== label.textContent) label.textContent = waiting.textContent;
    if (!surface.isConnected && !waiting && !document.querySelector("[data-entry-projection-screen]")) cancel();
  });
  function clear() {
    destination.disconnect();
    window.removeEventListener("popstate", cancel);
    window.removeEventListener("pagehide", cancel);
    layer.remove();
    if (handoff?.layer === layer) handoff = undefined;
  }
  function cancel() {
    takeProjection(path);
    clear();
  }
  window.addEventListener("popstate", cancel);
  window.addEventListener("pagehide", cancel);
  handoff = { path, layer, matte, light, clear };

  // Keep the real upload robots in their last live shot until the opaque cut.
  // Only the light travels between shots.
  const cover = matte.animate([{ opacity: 0 }, { opacity: 1 }],
    { duration: 180, easing: "ease-in", fill: "forwards" });
  void cover.finished.then(() => {
    if (handoff?.layer !== layer) return;
    if (location.pathname !== from || !surface.isConnected) { cancel(); return; }
    layer.dataset.covered = "";
    layer.removeAttribute("aria-hidden");
    label.textContent = message;
    destination.observe(document.body, { subtree: true, childList: true, characterData: true });
    navigate(path);
  }, clear);
}

export function dismissHandoff(path: string) {
  takeProjection(path);
  if (handoff?.path === path) handoff.clear();
}

export function meetProjectionWall(path: string, room: HTMLElement, wall: HTMLElement) {
  const transfer = handoff;
  if (!transfer || transfer.path !== path || transfer.layer.hasAttribute("data-arrived")) return;
  const transform = getComputedStyle(wall).transform;
  const matrix = new DOMMatrix(transform === "none" ? undefined : transform);
  const origin = room.getBoundingClientRect();
  const rect = wall.getBoundingClientRect();
  const points = transform !== "none" ? [[0, 0], [wall.offsetWidth, 0], [wall.offsetWidth, wall.offsetHeight], [0, wall.offsetHeight]]
    .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix))
    .map(({ x, y, w }) => [origin.left + x / w, origin.top + y / w]) :
    [[rect.left, rect.top], [rect.right, rect.top], [rect.right, rect.bottom], [rect.left, rect.bottom]];
  transfer.layer.dataset.arrived = "";
  transfer.layer.setAttribute("aria-hidden", "true");
  transfer.matte.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-out", fill: "forwards" });
  const current = getComputedStyle(transfer.light);
  transfer.light.animate([
    { clipPath: current.clipPath, opacity: current.opacity },
    { clipPath: polygon(points), opacity: .76, offset: .65 },
    { clipPath: polygon(points), opacity: 0 },
  ], { duration: 370, easing: "cubic-bezier(.24,.65,.28,1)", fill: "forwards" })
    .finished.then(transfer.clear, transfer.clear);
}
