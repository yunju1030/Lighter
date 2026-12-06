"use client";

type Shot = {
  key: string;
  surface: HTMLElement;
  box: DOMRect;
  angle: number;
};

type Journey = {
  url: URL;
  origin: string;
  shots: Shot[];
  overlay: HTMLDivElement;
  observer: MutationObserver;
  watchdog: number;
  moving: boolean;
  keyboard: boolean;
};

let active: Journey | undefined;

function finish(journey: Journey) {
  if (active !== journey) return;
  journey.observer.disconnect();
  window.clearTimeout(journey.watchdog);
  window.removeEventListener("popstate", interrupt);
  window.removeEventListener("pagehide", interrupt);
  window.removeEventListener("resize", interrupt);
  journey.overlay.remove();
  delete document.documentElement.dataset.captureMoving;
  active = undefined;
  if (journey.moving && journey.keyboard && journey.url.pathname === location.pathname && document.activeElement === document.body) {
    document.querySelector<HTMLElement>("#case-title")?.focus({ preventScroll: true });
  }
}

function interrupt() {
  if (active) finish(active);
}

// Freeze the source at its painted size, including inherited styles that would
// otherwise be lost when Next replaces the list. Checkout controls stay inert.
function snapshot(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement;
  const from = [element, ...element.querySelectorAll("*")];
  const to = [clone, ...clone.querySelectorAll("*")];
  from.forEach((node, index) => {
    const copy = to[index] as HTMLElement | SVGElement;
    const css = getComputedStyle(node);
    for (const prop of css) copy.style.setProperty(prop, css.getPropertyValue(prop));
    copy.style.animation = "none";
    copy.style.transition = "none";
    copy.removeAttribute("id");
    copy.removeAttribute("name");
    copy.removeAttribute("data-capture-key");
    copy.removeAttribute("data-capture-target");
    if (node instanceof HTMLInputElement && copy instanceof HTMLInputElement) copy.checked = node.checked;
  });
  Object.assign(clone.style, {
    position: "absolute", inset: "0 auto auto 0", margin: "0", transform: "none",
    translate: "none", rotate: "none", scale: "none", opacity: "1", visibility: "visible",
    pointerEvents: "none", boxSizing: "border-box",
  });
  return clone;
}

function angleOf(element: HTMLElement) {
  const css = getComputedStyle(element);
  if (css.transform === "none") return 0;
  const matrix = new DOMMatrix(css.transform);
  return Math.atan2(matrix.b, matrix.a);
}

function pose(box: DOMRect, width: number, height: number, angle: number) {
  return `translate(${box.left + box.width / 2}px, ${box.top + box.height / 2}px) rotate(${angle}rad) scale(${width}, ${height}) translate(-50%, -50%)`;
}

export function startCaptureTransition(href: string, sources: readonly HTMLElement[], navigate: (animated: boolean) => void) {
  interrupt();
  const overlay = document.createElement("div");
  overlay.dataset.captureFlight = "";
  overlay.inert = true;
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "85", overflow: "hidden" });
  const shots: Shot[] = [];
  for (const source of sources) {
    const box = source.getBoundingClientRect();
    const key = source.dataset.captureKey;
    if (!key || box.width < 1 || box.height < 1 || box.bottom < 0 || box.top > innerHeight) continue;
    const surface = snapshot(source);
    const angle = angleOf(source);
    Object.assign(surface.style, {
      width: source.offsetWidth + "px", height: source.offsetHeight + "px",
      transformOrigin: "0 0", transform: pose(box, 1, 1, angle),
    });
    shots.push({ key, surface, box, angle });
    overlay.prepend(surface);
  }
  if (!shots.length) { navigate(false); return; }
  document.body.append(overlay);
  const observer = new MutationObserver(alignCaptureTransition);
  const journey: Journey = { url: new URL(href, location.href), origin: location.href, shots, overlay, observer, watchdog: 0, moving: false, keyboard: !!document.activeElement?.matches(":focus-visible") };
  active = journey;
  document.documentElement.dataset.captureMoving = "";
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("pagehide", interrupt);
  window.addEventListener("popstate", interrupt);
  window.addEventListener("resize", interrupt);
  journey.watchdog = window.setTimeout(() => finish(journey), 4500);
  try { navigate(true); } catch (error) { finish(journey); throw error; }
}

// Move one bitmap from the focused thumbnail crop to the full portrait.
// Keeping the image proportional avoids double text midway through the expansion.
function expandPhotograph(shot: Shot, target: HTMLElement, timing: KeyframeAnimationOptions) {
  const { surface, box, angle } = shot;
  const img = surface.querySelector("img");
  const full = target.querySelector("img");
  const crop = img?.parentElement;
  if (!img || !crop || !full || !img.naturalWidth || (img.currentSrc || img.src) !== (full.currentSrc || full.src)) return;
  const end = target.getBoundingClientRect();
  const height = crop.clientHeight, width = crop.clientWidth, top = crop.offsetTop;
  const css = getComputedStyle(img);
  const scale = css.transform === "none" ? 1 : new DOMMatrix(css.transform).a;
  const fit = Math.max(width / img.naturalWidth, height / img.naturalHeight);
  const drawnWidth = img.naturalWidth * fit;
  const drawnHeight = img.naturalHeight * fit;
  const offset = css.objectPosition.split(" ").map(v => parseFloat(v) / 100);
  const x = (width - drawnWidth) * offset[0] * scale + width * (1 - scale) / 2;
  const y = (height - drawnHeight) * offset[1] * scale + height * (1 - scale) / 2;
  const sourceWidth = surface.offsetWidth, sourceHeight = surface.offsetHeight;
  Object.assign(crop.style, { position: "absolute", inset: "0", width: "auto", height: "auto" });
  Object.assign(img.style, { position: "absolute", transform: "none", maxWidth: "none", maxHeight: "none" });
  const px = (n: number) => n + "px";
  img.animate([
    { left: px(x), top: px(y), width: px(drawnWidth * scale), height: px(drawnHeight * scale) },
    { left: "0px", top: "0px", width: px(end.width), height: px(end.height) },
  ], timing);
  crop.animate([{ top: px(top) }, { top: "0px" }], timing);
  surface.querySelector("figcaption")?.animate([{ opacity: 1 }, { opacity: 0, offset: .4 }, { opacity: 0 }], timing);
  return surface.animate([
    { width: px(sourceWidth), height: px(sourceHeight), transform: pose(box, 1, 1, angle) },
    { width: px(end.width), height: px(end.height), transform: pose(end, 1, 1, 0), borderRadius: getComputedStyle(target).borderRadius },
  ], timing).finished;
}

export function alignCaptureTransition() {
  const journey = active;
  if (!journey || journey.moving) return;
  if (location.pathname !== journey.url.pathname || location.search !== journey.url.search) {
    if (location.href !== journey.origin) finish(journey);
    return;
  }
  const targets = journey.shots.map(shot => document.querySelector<HTMLElement>(`[data-capture-target="${CSS.escape(shot.key)}"]`));
  if (targets.some(target => !target || !target.offsetWidth)) return;
  journey.moving = true;
  journey.observer.disconnect();
  window.scrollTo({ top: 0, behavior: "instant" });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reduced ? 100 : 510;
  const animations = journey.shots.map((shot, i) => {
    const { surface, box, angle } = shot;
    const target = targets[i]!;
    const end = target.getBoundingClientRect();
    const timing = { duration, easing: "cubic-bezier(.22,.72,.25,1)", fill: "both" as const };
    if (!reduced && (shot.key === "bad" || shot.key === "good")) {
      const photo = expandPhotograph(shot, target, timing);
      if (photo) return photo;
    }
    const dest = snapshot(target);
    Object.assign(dest.style, { transformOrigin: "0 0", width: end.width + "px", height: end.height + "px" });
    surface.after(dest);
    const sourceWidth = surface.offsetWidth, sourceHeight = surface.offsetHeight;
    const destPose = pose(end, 1, 1, 0);
    surface.animate([
      { transform: pose(box, 1, 1, angle), opacity: 1 },
      { transform: reduced ? pose(box, 1, 1, angle) : pose(end, end.width / sourceWidth, end.height / sourceHeight, 0), opacity: 0 },
    ], timing);
    return dest.animate([
      { transform: reduced ? destPose : pose(box, sourceWidth / end.width, sourceHeight / end.height, angle), opacity: 0 },
      { transform: destPose, opacity: 1 },
    ], timing).finished;
  });
  void Promise.allSettled(animations).then(() => finish(journey));
}
