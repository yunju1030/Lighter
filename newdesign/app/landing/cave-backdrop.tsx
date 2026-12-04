"use client";

import { useEffect, useRef } from "react";
import styles from "./landing.module.css";

export function CaveBackdrop() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const view = stage.current;
    const surface = canvas.current;
    const journey = view?.parentElement;
    if (!view || !surface || !journey) return;

    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let pending: AbortController | undefined;
    let disconnect: (() => void) | undefined;

    function updateMode() {
      if (!view || !surface || !journey) return;
      pending?.abort();
      disconnect?.();
      disconnect = undefined;
      delete journey.dataset.live;
      if (reducedMotion.matches) return;
      const controller = new AbortController();
      pending = controller;
      void import("./cave-scene")
        .then(async ({ mountCave }) => {
          if (controller.signal.aborted) return;
          const dispose = await mountCave(surface, view, journey, controller.signal);
          if (controller.signal.aborted) dispose();
          else disconnect = dispose;
        })
        .catch(() => { if (!controller.signal.aborted) delete journey.dataset.live; });
    }
    updateMode();
    reducedMotion.addEventListener("change", updateMode);
    return () => {
      reducedMotion.removeEventListener("change", updateMode);
      pending?.abort();
      disconnect?.();
      delete journey.dataset.live;
    };
  }, []);

  return <div ref={stage} className={styles.stage} aria-hidden="true">
    <canvas ref={canvas} className={styles.canvas} />
  </div>;
}
