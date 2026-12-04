export function cameraDuration() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240;
}
