"use client";

import { useLayoutEffect, useRef } from "react";
import { casePage, desktopAreas, type DesktopAction, type DesktopRoute } from "./desktop-screen";

export function CrtExplorer({ route, onAction, onFocusItem }: {
  route: DesktopRoute;
  onAction: (action: DesktopAction) => void;
  onFocusItem: (action: DesktopAction | null) => void;
}) {
  const previous = useRef(false);
  const shortcut = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { file, path } = casePage(route);
  useLayoutEffect(() => {
    if (route) title.current?.focus({ preventScroll: true });
    else if (previous.current) shortcut.current?.focus({ preventScroll: true });
    previous.current = route !== null;
  }, [route]);

  return <div role={route ? "dialog" : undefined} aria-label={route ? "Lighter 사례 탐색기" : undefined}
    onKeyDown={(event) => { if (route && event.key === "Escape") onAction("close"); }}>
    {route && <>
      <h2 tabIndex={-1} ref={title}>Lighter 사례 탐색기</h2>
      <p>경로 {path}</p>
      {file && <>
        <p>예시 데이터</p><h3>{file.title}</h3>
        <dl><dt>상황</dt><dd>{file.situation}</dd><dt>문제 지점</dt><dd>{file.issue}</dd></dl>
      </>}
      {route === "root" && <button type="button" disabled>뒤로 가기</button>}
    </>}
    {desktopAreas(route).filter(({ action }) => action !== "start").map(({ action, label }) =>
      <button type="button" key={action} ref={action === "open" ? shortcut : undefined} onFocus={() => onFocusItem(action)} onBlur={() => onFocusItem(null)} onClick={() => onAction(action)}>
        {label}
      </button>)}
  </div>;
}
