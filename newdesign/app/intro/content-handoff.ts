"use client";

// Keep the outgoing editorial content painted beneath the live robot while the
// router swaps layouts. The copy is inert and never supplies a second robot.
export function beginContentHandoff() {
  const main = document.querySelector<HTMLElement>("main[data-flight-content]");
  if (!main?.parentElement) return;
  const bounds = main.getBoundingClientRect();
  if (!bounds.width || bounds.bottom <= 0) return;
  const surface = main.parentElement;
  const layer = document.createElement("div");
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.dataset.contentHandoff = "";
  const backdrop = getComputedStyle(surface);
  const headerHeight = surface.querySelector(":scope > header")?.getBoundingClientRect().bottom ?? bounds.top;
  Object.assign(layer.style, {
    position: "fixed", inset: "0", overflow: "hidden", pointerEvents: "none", zIndex: "4",
    clipPath: `inset(${Math.max(0, headerHeight)}px 0 0)`,
    background: backdrop.background, color: backdrop.color, fontFamily: backdrop.fontFamily,
  });
  for (const name of backdrop) {
    if (name.startsWith("--")) layer.style.setProperty(name, backdrop.getPropertyValue(name));
  }
  const copy = main.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-flight-content");
  Object.assign(copy.style, {
    position: "absolute", margin: "0", top: bounds.top + "px", left: bounds.left + "px",
    width: bounds.width + "px", pointerEvents: "none",
  });
  copy.querySelectorAll("[id], [name]").forEach(node => {
    node.removeAttribute("id");
    node.removeAttribute("name");
  });
  copy.querySelectorAll<HTMLElement>("[data-flight-dock], [data-capture-target]").forEach(node => {
    node.removeAttribute("data-flight-dock");
    node.removeAttribute("data-capture-target");
  });
  // The entrance animation of a cloned thumbnail would otherwise rewind.
  const thumbnails = main.querySelectorAll<HTMLElement>("[data-capture-key]");
  copy.querySelectorAll<HTMLElement>("[data-capture-key]").forEach((element, index) => {
    const style = getComputedStyle(thumbnails[index]);
    element.style.animation = "none";
    element.style.transform = style.transform;
    element.style.opacity = style.opacity;
  });
  layer.append(copy);
  document.body.append(layer);

  const events = new AbortController();
  const cancel = () => { events.abort(); layer.remove(); };
  for (const name of ["resize", "wheel", "pointerdown", "keydown", "pagehide"]) {
    window.addEventListener(name, cancel, { signal: events.signal, passive: true });
  }
  let fading = false;
  return {
    cancel,
    arrive() {
      if (fading || !layer.isConnected) return;
      fading = true;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: reduced ? 90 : 240, easing: "cubic-bezier(.25,.65,.35,1)", fill: "forwards",
      });
      void fade.finished.then(cancel, cancel);
    },
  };
}
