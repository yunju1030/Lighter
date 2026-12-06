import type { Screen, ScreenId } from "./domain";
import type { CanvasView } from "./import-project";

export type ReviewLocation = {
  journey: Exclude<CanvasView["journeyIndex"], undefined>;
  screenId: ScreenId;
};

export function readReviewLocation(path: string, screens: Screen[], journeyCount: number): ReviewLocation | undefined {
  if (typeof window === "undefined" || location.pathname !== path) return;
  const saved = window.history.state?.lighterReview;
  if (saved?.path !== path || !screens.some(({ id }) => id === saved.screenId)) return;
  if (saved.journey === "summary" || saved.journey === null ||
      (Number.isInteger(saved.journey) && saved.journey >= 0 && saved.journey < journeyCount)) {
    return { journey: saved.journey, screenId: saved.screenId };
  }
}

export function recordReviewLocation(path: string, from: ReviewLocation, to: ReviewLocation, push: boolean) {
  if (location.pathname !== path || (from.journey === to.journey && from.screenId === to.screenId)) return;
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
