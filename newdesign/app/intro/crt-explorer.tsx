"use client";

import { useLayoutEffect, useRef } from "react";
import { desktopAreas, desktopCopy, type DesktopAction, type DesktopRoute } from "./desktop-apps";
import styles from "./intro.module.css";

export function CrtExplorer({ route, onAction, onFocusItem }: {
  route: DesktopRoute;
  onAction: (action: DesktopAction) => void;
  onFocusItem: (action: DesktopAction | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const opener = useRef<DesktopAction>("music");
  const app = route?.app;
  useLayoutEffect(() => {
    if (app) {
      if (!previous.current) opener.current = app;
      title.current?.focus({ preventScroll: true });
    } else if (previous.current) {
      root.current?.querySelector<HTMLButtonElement>(`[data-action="${opener.current}"]`)?.focus({ preventScroll: true });
    }
    previous.current = app;
  }, [app]);

  const copy = desktopCopy(route);
  return <div ref={root} className={styles.desktopControls} role={route ? "dialog" : "group"} aria-label={copy.title}
    onKeyDown={(event) => {
      if (route && event.key === "Escape") { event.preventDefault(); onAction("close"); }
    }}>
    {route && <>
      <h2 tabIndex={-1} ref={title}>{copy.title}</h2>
      <p aria-live="polite">{copy.heading} {copy.detail} {copy.note}</p>
    </>}
    <div className={styles.desktopButtons} data-game={app === "stars" || app === "pairs"}>
      {desktopAreas(route).filter(({ action }) => action !== "start").map(({ action, label, disabled }) =>
        <button type="button" key={action} data-action={action} aria-disabled={disabled || undefined}
          onFocus={() => onFocusItem(action)} onBlur={() => onFocusItem(null)} onClick={() => { if (!disabled) onAction(action); }}>
          {label}
        </button>)}
    </div>
  </div>;
}
