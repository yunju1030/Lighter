import type { Screen, ScreenId } from "./domain";
import type { CanvasView, CanvasViewport } from "./import-project";

export type ReviewLocation = {
  journey: Exclude<CanvasView["journeyIndex"], undefined>;
  screenId: ScreenId;
  results?: { scope: "project" | "page"; findingId?: string; viewport?: CanvasViewport };
};

export function readReviewLocation(path: string, screens: Screen[], journeyCount: number): ReviewLocation | undefined {
  if (typeof window === "undefined" || location.pathname !== path) return;
  const saved = window.history.state?.lighterReview;
  if (saved?.path !== path || !screens.some(({ id }) => id === saved.screenId)) return;
  if (saved.journey === "summary" || saved.journey === null ||
      (Number.isInteger(saved.journey) && saved.journey >= 0 && saved.journey < journeyCount)) {
    const results = saved.results;
    const point = results?.viewport;
    const viewport = point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.zoom) && point.zoom > 0
      ? { x: point.x, y: point.y, zoom: point.zoom } : undefined;
    return { journey: saved.journey, screenId: saved.screenId,
      results: results && (results.scope === "project" || results.scope === "page") ? {
        scope: results.scope, findingId: typeof results.findingId === "string" ? results.findingId : undefined, viewport,
      } : undefined };
  }
}

export function recordReviewLocation(path: string, from: ReviewLocation, to: ReviewLocation, push: boolean) {
  if (location.pathname !== path || (from.journey === to.journey && from.screenId === to.screenId && from.results?.findingId === to.results?.findingId)) return;
  const history = window.history;
  const state = (place: ReviewLocation) => ({ ...history.state, lighterReview: { path, ...place } });
  if (push) {
    // A direct link or old saved project can have no review state on its original entry.
    history.replaceState(state(from), "");
    history.pushState(state(to), "");
  } else {
    history.replaceState(state(to), "");
  }
}
