type Bounds = { x: number; y: number; width: number; height: number };
type Pane = Pick<Bounds, "width" | "height">;
export type StudioView = "entry" | "selected" | "overview";

/** Frame coordinates are in the canvas world. Insets are in pixels of the visible pane. */
export function studioViewport(pane: Pane, all: Bounds, selected: Bounds, view: StudioView) {
  const side = Math.min(28, pane.width * 0.045);
  const vertical = Math.min(26, pane.height * 0.05);
  const width = Math.max(1, pane.width - side * 2);
  const height = Math.max(1, pane.height - vertical * 2);
  const overviewZoom = Math.max(0.01, Math.min(1, width / all.width, height / all.height));
  const overview = view === "overview" || (view === "entry" && overviewZoom >= 0.85);
  const bounds = overview ? all : selected;
  const zoom = overview ? overviewZoom : view === "selected" ? 1 :
    Math.min(1, width / selected.width, Math.max(0.88, height / selected.height));
  // Keep the title and the start of the preview visible on a short viewport.
  const left = side + Math.max(0, (width - bounds.width * zoom) / 2);
  const head = vertical + Math.max(0, (height - bounds.height * zoom) / 2);
  return { x: left - bounds.x * zoom, y: head - bounds.y * zoom, zoom };
}
