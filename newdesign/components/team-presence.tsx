"use client";

import { ViewportPortal, useViewport } from "@xyflow/react";
import { MousePointer2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ScreenId } from "../lib/domain";
import type { CommentViewport } from "../lib/team-comments";
import { cursorInterval, isCursorPoint, type CursorPoint, type TeamCursor } from "../lib/team-presence";

type Publish = (point: CursorPoint | null, leavingFrame?: ScreenId) => void;
const Publisher = createContext<Publish | null>(null);
const Cursors = createContext<TeamCursor[]>([]);
export const usePublishTeamCursor = () => useContext(Publisher);

function createCursorChannel(endpoint: string) {
  let point: CursorPoint | null = null;
  let id = "";
  let sequence = 0;
  let queued: ReturnType<typeof setTimeout> | undefined;
  let nextSend = 0;
  let connected = false;
  let inFlight = false;
  let dirty = false;

  function schedule() {
    if (connected && dirty && !inFlight && queued === undefined) {
      queued = setTimeout(send, Math.max(0, nextSend - performance.now()));
    }
  }
  async function send() {
    queued = undefined;
    if (!connected) return;
    dirty = false;
    inFlight = true;
    nextSend = performance.now() + cursorInterval;
    try {
      await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, sequence: ++sequence, point }), keepalive: true, signal: AbortSignal.timeout(4000),
      });
    } catch { /* The next move or heartbeat sends the latest point. */ }
    finally { inFlight = false; schedule(); }
  }
  function publish(next: CursorPoint | null, leavingFrame?: ScreenId) {
    if (!next && (!point || (leavingFrame && point.frameId !== leavingFrame))) return;
    point = next;
    dirty = true;
    schedule();
  }
  return {
    publish,
    identity() { return id ||= crypto.randomUUID(); },
    opened() {
      connected = true;
      if (point) dirty = true;
      schedule();
    },
    disconnected() { connected = false; clearTimeout(queued); queued = undefined; },
    heartbeat() { if (point) publish(point); },
  };
}

export function useCursorStream(endpoint: string) {
  const [cursors, setCursors] = useState<TeamCursor[]>([]);
  const channel = useMemo(() => createCursorChannel(endpoint), [endpoint]);

  useEffect(() => {
    const interval = setInterval(channel.heartbeat, 1800);
    const hide = () => channel.publish(null);
    const visibility = () => { if (document.hidden) hide(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("offline", hide);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("offline", hide);
    };
  }, [channel]);

  const receive = useCallback((event: MessageEvent) => {
    try {
      const data: unknown = JSON.parse(event.data);
      if (!Array.isArray(data) || data.length > 100) return;
      setCursors(data.filter((cursor): cursor is TeamCursor => !!cursor && typeof cursor.id === "string" &&
        typeof cursor.name === "string" && isCursorPoint(cursor.point)));
    } catch { /* A later snapshot replaces cursor state. */ }
  }, []);
  const clear = useCallback(() => setCursors([]), []);
  return useMemo(() => ({ ...channel, cursors, receive, clear }), [channel, cursors, receive, clear]);
}

export function TeamPresence({ publish, cursors, children }: {
  publish: Publish; cursors: TeamCursor[]; children: ReactNode;
}) {
  return <Publisher.Provider value={publish}><Cursors.Provider value={cursors}>{children}</Cursors.Provider></Publisher.Provider>;
}

function CursorGlyph({ cursor, x, y, zoom }: { cursor: TeamCursor; x: number; y: number; zoom: number }) {
  return <span className="team-cursor" data-cursor-id={cursor.id}
    style={{ left: x, top: y, transform: `scale(${1 / zoom})` }}>
    <MousePointer2 aria-hidden="true" size={17} /><span>{cursor.name}</span>
  </span>;
}

export function TeamCanvasCursors() {
  const cursors = useContext(Cursors);
  const { zoom } = useViewport();
  return <ViewportPortal><div className="team-canvas-cursors" aria-hidden="true">
    {cursors.filter(({ point }) => !point.frameId).map((cursor) =>
      <CursorGlyph key={cursor.id} cursor={cursor} {...cursor.point} zoom={zoom} />)}
  </div></ViewportPortal>;
}

export function TeamFrameCursors({ frameId, viewport }: { frameId: ScreenId; viewport: CommentViewport }) {
  const cursors = useContext(Cursors);
  const { zoom } = useViewport();
  return <div className="team-frame-cursors" aria-hidden="true">
    {cursors.map((cursor) => {
      const { point } = cursor;
      if (point.frameId !== frameId) return null;
      const x = point.x - viewport.x;
      const y = point.y - viewport.y;
      return x >= 0 && y >= 0 && x < viewport.width && y < viewport.height
        ? <CursorGlyph key={cursor.id} cursor={cursor} x={x} y={y} zoom={zoom} /> : null;
    })}
  </div>;
}
