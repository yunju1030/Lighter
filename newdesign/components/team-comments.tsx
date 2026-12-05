"use client";

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift, useDismiss,
  useFloating, useInteractions, useRole,
} from "@floating-ui/react";
import { Check, MessageCircle, X } from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type CSSProperties, type ReactNode,
} from "react";
import { useViewport } from "@xyflow/react";
import { newerTeamEditing, type TeamEditingState } from "../lib/team-editing";
import type { ScreenId } from "../lib/domain";
import type { CommentMutation, CommentPoint, CommentSnapshot, CommentThread, CommentViewport } from "../lib/team-comments";

import { TeamPresence, useCursorStream } from "./team-presence";
import { createTeamLayoutChannel } from "./team-layout";

type CommentPanel =
  | { kind: "draft"; frameId: ScreenId; point: CommentPoint }
  | { kind: "thread"; frameId: ScreenId; id: string; reveal?: boolean }
  | { kind: "list"; frameId: ScreenId };

type TeamEvent = { revision: string; threads: CommentThread[] | null; editing: TeamEditingState };
type CommentsContext = {
  editing: TeamEditingState;
  layout: ReturnType<typeof createTeamLayoutChannel>;
  acceptEditing: (state: TeamEditingState) => void;
  threads: CommentThread[];
  mode: boolean;
  panel: CommentPanel | null;
  connection: "connecting" | "live" | "denied";
  show: (panel: CommentPanel | null) => void;
  openSavedThread: (frameId: ScreenId, point: CommentPoint, id: string) => void;
  toggleMode: () => void;
  escape: () => void;
  write: (command: CommentMutation) => Promise<void>;
};

const Context = createContext<CommentsContext | null>(null);
export const useTeamComments = () => useContext(Context);

export function TeamCommentProvider({ id, children }: { id: string; children: ReactNode }) {
  const [editing, setEditing] = useState<TeamEditingState>({ workVersion: "-1", lockRevision: "-1", lock: null });
  const [snapshot, setSnapshot] = useState<CommentSnapshot>({ revision: "-1", threads: [] });
  const [connection, setConnection] = useState<CommentsContext["connection"]>("connecting");
  const [mode, setMode] = useState(false);
  const [panel, show] = useState<CommentPanel | null>(null);
  const endpoint = "/api/teams/" + encodeURIComponent(id) + "/comments";
  const layout = useMemo(() => createTeamLayoutChannel("/api/teams/" + encodeURIComponent(id) + "/layout"), [id]);

  const { publish, identity, opened, disconnected, cursors, receive, clear } = useCursorStream(endpoint);
  const acceptEditing = useCallback((state: TeamEditingState) => {
    setEditing((current) => newerTeamEditing(current, state));
  }, []);
  const accept = useCallback((value: TeamEvent) => {
    if (value.threads) {
      const next = { revision: value.revision, threads: value.threads };
      setSnapshot((current) => BigInt(next.revision) > BigInt(current.revision) ? next : current);
    }
    acceptEditing(value.editing);
  }, [acceptEditing]);

  useEffect(() => {
    const control = new AbortController();
    let events: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let clearCursors: ReturnType<typeof setTimeout> | undefined;
    function deny() {
      events?.close();
      disconnected();
      clear();
      layout.clear();
      setConnection("denied");
      setSnapshot({ revision: "-1", threads: [] });
      setEditing({ workVersion: "-1", lockRevision: "-1", lock: null });
      show(null);
      setMode(false);
    }
    function connect() {
      const source = new EventSource(endpoint + "?stream=1&cursor=" + identity());
      events = source;
      source.onopen = () => {
        clearTimeout(clearCursors);
        setConnection("live");
        opened();
      };
      source.addEventListener("cursors", receive);
      source.addEventListener("layout", layout.receive);
      source.onmessage = (event) => {
        try { accept(JSON.parse(event.data) as TeamEvent); }
        catch { /* The next authorized snapshot replaces out-of-date state. */ }
      };
      source.onerror = async () => {
        disconnected();
        clearTimeout(clearCursors);
        clearCursors = setTimeout(clear, 1600);
        setConnection("connecting");
        if (source.readyState !== EventSource.CLOSED) return;
        const status = await fetch(endpoint, { signal: control.signal, cache: "no-store" }).catch(() => null);
        if (control.signal.aborted) return;
        if (status?.status === 404) deny();
        else retry = setTimeout(connect, 1800);
      };
      source.addEventListener("denied", deny);
    }
    connect();
    return () => {
      control.abort(); events?.close(); disconnected();
      clearTimeout(retry); clearTimeout(clearCursors);
    };
  }, [accept, clear, disconnected, endpoint, identity, layout, opened, receive]);

  useEffect(() => {
    if (!mode && !panel) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMode(false);
      show(null);
    }
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [mode, panel]);

  const value: CommentsContext = {
    threads: snapshot.threads, mode, panel, connection, show, editing, acceptEditing, layout,
    openSavedThread: (frameId, point, id) => show((current) =>
      current?.kind === "draft" && current.frameId === frameId && current.point === point
        ? { kind: "thread", frameId, id } : current),
    toggleMode: () => { setMode((enabled) => !enabled); show(null); },
    escape: () => { setMode(false); show(null); },
    async write(command) {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command), signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "댓글을 저장하지 못했습니다. 다시 시도해 주세요.");
      }
      // The write is already committed. The stream catches up even if this refresh fails.
      const latest = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (latest?.ok) {
        const data = await latest.json().catch(() => null);
        if (data) accept(data);
      }
    },
  };
  return <Context.Provider value={value}><TeamPresence publish={publish} cursors={cursors}>{children}</TeamPresence></Context.Provider>;
}

export function TeamCommentMode() {
  const comments = useTeamComments();
  if (!comments) return null;
  return <button type="button" className="studio-tool team-comment-mode" aria-pressed={comments.mode}
      title="댓글 모드" aria-label="댓글 모드"
      disabled={comments.connection === "denied"} onClick={comments.toggleMode}>
      <MessageCircle size={15} aria-hidden="true" /><span>댓글 모드</span>
    </button>;
}

function useCommentPopup(open: boolean, close: () => void) {
  const floating = useFloating({
    open, placement: "right-start", strategy: "fixed",
    onOpenChange(next) { if (!next) close(); },
    middleware: [offset(10), flip({ padding: 10 }), shift({ padding: 10, crossAxis: true })],
    whileElementsMounted: (reference, element, update) => autoUpdate(reference, element, update, { animationFrame: true }),
  });
  const interactions = useInteractions([useDismiss(floating.context, { escapeKey: false }), useRole(floating.context, { role: "dialog" })]);
  return { ...floating, ...interactions };
}

function CommentPopup({ label, floating, children }: { label: string; floating: ReturnType<typeof useCommentPopup>; children: ReactNode }) {
  const { setFloating } = floating.refs;
  return <FloatingPortal>
    <FloatingFocusManager context={floating.context} modal={false} returnFocus={false}>
      <section ref={setFloating} style={floating.floatingStyles} className="team-comment-popup"
        {...floating.getFloatingProps({ "aria-label": label, onWheel: (e) => e.stopPropagation(),
          onPointerDown: (e) => e.stopPropagation(), onClick: (e) => e.stopPropagation() })}>
        {children}
      </section>
    </FloatingFocusManager>
  </FloatingPortal>;
}

export function FrameCommentCount({ frameId, focus }: { frameId: ScreenId; focus: () => void }) {
  const comments = useTeamComments();
  if (!comments) return null;
  return <CommentCount frameId={frameId} focus={focus} comments={comments} />;
}

function CommentCount({ frameId, focus, comments }: { frameId: ScreenId; focus: () => void; comments: CommentsContext }) {
  const [includeResolved, setIncludeResolved] = useState(false);
  const open = comments.panel?.kind === "list" && comments.panel.frameId === frameId;
  const floating = useCommentPopup(open, () => comments.show(null));
  const { setReference } = floating.refs;
  const threads = comments.threads.filter((thread) => thread.frameId === frameId);
  const unresolved = threads.filter((thread) => !thread.resolved).length;
  return <>
    <button type="button" ref={setReference} className="frame-comment-count nodrag nopan nowheel"
      aria-label={`페이지 댓글 · 미해결 ${unresolved}개`} {...floating.getReferenceProps({
        onClick(event) {
          event.stopPropagation();
          setIncludeResolved(false);
          comments.show(open ? null : { kind: "list", frameId });
        },
      })}><MessageCircle size={13} aria-hidden="true" /> {unresolved}</button>
    {open && <CommentPopup label="페이지 댓글" floating={floating}>
      <div className="team-comment-heading"><strong>페이지 댓글</strong>
        <button type="button" className="icon-button" aria-label="페이지 댓글 닫기" onClick={() => comments.show(null)}><X size={16} /></button>
      </div>
      <label className="team-comment-resolved"><input type="checkbox" checked={includeResolved}
        onChange={(event) => setIncludeResolved(event.target.checked)} /> 해결된 스레드 포함</label>
      {!threads.some((thread) => !thread.resolved || includeResolved) && <p>표시할 댓글이 없습니다.</p>}
      <ul className="team-comment-list">
        {threads.filter((thread) => !thread.resolved || includeResolved).map((thread) => <li key={thread.id}>
          <button type="button" className="import-secondary" onClick={() => {
            focus();
            comments.show({ kind: "thread", frameId, id: thread.id, reveal: true });
          }}>
            <strong>{thread.messages[0].author}{thread.resolved && " · 해결됨"}</strong>
            <span>{thread.messages[0].body}</span>
          </button>
        </li>)}
      </ul>
    </CommentPopup>}
  </>;
}

type FrameCommentPosition = { point: CommentPoint; visible: boolean };

export function PreviewCommentPins({ frameId, viewport }: { frameId: ScreenId; viewport: CommentViewport }) {
  const comments = useTeamComments();
  const positions = useMemo(() => {
    const translate = (point: CommentPoint): FrameCommentPosition => {
      const x = point.x - viewport.x;
      const y = point.y - viewport.y;
      return { point: { x, y }, visible: x >= 0 && y >= 0 && x < viewport.width && y < viewport.height };
    };
    return { translate };
  }, [viewport]);
  if (!comments) return null;
  const panel = comments.panel?.frameId === frameId ? comments.panel : null;
  return <div className="preview-comment-layer">
    {comments.threads.filter((thread) => thread.frameId === frameId &&
      (!thread.resolved || (panel?.kind === "thread" && panel.id === thread.id))).map((thread) => (
        <CommentPin key={thread.id} thread={thread} frameId={frameId} position={positions.translate(thread)}
          open={panel?.kind === "thread" && panel.id === thread.id} comments={comments} />
    ))}
    {panel?.kind === "draft" && <DraftPin key={`${panel.point.x}:${panel.point.y}`} frameId={frameId} point={panel.point}
      position={positions.translate(panel.point)} comments={comments} />}
  </div>;
}

function pinStyle(position: FrameCommentPosition, zoom: number): CSSProperties {
  return { left: position.point.x, top: position.point.y, transform: `translate(-50%, -50%) scale(${1 / zoom})`,
    visibility: position.visible ? "visible" : "hidden" };
}

function DraftPin({ frameId, point, position, comments }: {
  frameId: ScreenId; point: CommentPoint; position: FrameCommentPosition; comments: CommentsContext;
}) {
  const { zoom } = useViewport();
  const floating = useCommentPopup(position.visible, () => comments.show(null));
  const { setReference } = floating.refs;
  return <>
    <span ref={setReference} className="team-comment-pin is-draft" style={pinStyle(position, zoom)} aria-hidden="true"><MessageCircle size={14} /></span>
    {position.visible && <CommentPopup label="새 댓글" floating={floating}>
      <div className="team-comment-heading"><strong>새 댓글</strong>
        <button type="button" className="icon-button" aria-label="댓글 작성 취소" onClick={() => comments.show(null)}><X size={16} /></button>
      </div>
      <CommentInput label="댓글 내용" action="댓글 달기" autoFocus send={async (id, body) => {
        await comments.write({ kind: "create", id, frameId, ...point, body });
        comments.openSavedThread(frameId, point, id);
      }} />
    </CommentPopup>}
  </>;
}

function CommentPin({ thread, frameId, position, open, comments }: {
  thread: CommentThread; frameId: ScreenId; position: FrameCommentPosition; open: boolean; comments: CommentsContext;
}) {
  const { zoom } = useViewport();
  const floating = useCommentPopup(open && position.visible, () => comments.show(null));
  const { setReference } = floating.refs;
  const author = thread.messages[0].author;
  return <>
    <button ref={setReference} type="button" className="team-comment-pin nodrag nopan nowheel"
      aria-label={`댓글 핀 · ${author}`} style={pinStyle(position, zoom)} {...floating.getReferenceProps({
        onClick(event) {
          event.stopPropagation();
          comments.show(open ? null : { kind: "thread", frameId, id: thread.id });
        },
      })}>{thread.resolved ? <Check size={14} aria-hidden="true" /> : <MessageCircle size={14} aria-hidden="true" />}</button>
    {open && position.visible && <CommentPopup label="댓글 스레드" floating={floating}>
      <CommentThreadBody thread={thread} comments={comments} />
    </CommentPopup>}
  </>;
}

const commentTime = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" });

function CommentThreadBody({ thread, comments }: { thread: CommentThread; comments: CommentsContext }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <>
    <div className="team-comment-heading"><strong>{thread.resolved ? "해결된 댓글" : "댓글"}</strong>
      <button type="button" className="import-secondary" disabled={busy} onClick={async () => {
        setError("");
        setBusy(true);
        try { await comments.write({ kind: "resolve", threadId: thread.id, resolved: !thread.resolved }); }
        catch (error) { setError(error instanceof Error ? error.message : "상태를 변경하지 못했습니다."); }
        finally { setBusy(false); }
      }}>{thread.resolved ? "재개" : "해결"}</button>
      <button type="button" className="icon-button" aria-label="댓글 닫기" onClick={() => comments.show(null)}><X size={16} /></button>
    </div>
    <ol className="team-comment-messages">
      {thread.messages.map((message) => {
        const date = Date.parse(message.createdAt);
        return <li key={message.id}>
          <div className="team-message-author"><strong>{message.author}</strong>
            {Number.isFinite(date) && <time dateTime={message.createdAt}>{commentTime.format(date)}</time>}
          </div>
          <p>{message.body}</p>
        </li>;
      })}
    </ol>
    {error && <p className="import-error" role="alert">{error}</p>}
    {!thread.resolved && <CommentInput label="답글 내용" action="답글 달기"
      send={(id, body) => comments.write({ kind: "reply", id, threadId: thread.id, body })} />}
  </>;
}

function CommentInput({ label, action, autoFocus, send }: {
  label: string; action: string; autoFocus?: boolean; send: (id: string, body: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ id: string; body: string } | null>(null);
  const submitting = useRef(false);
  return <form className="team-comment-form" onSubmit={async (event) => {
    event.preventDefault();
    const body = text.trim();
    if (submitting.current || !body) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    if (pending.current?.body !== body) pending.current = { id: crypto.randomUUID(), body };
    try {
      await send(pending.current.id, body);
      pending.current = null;
      setText("");
    } catch (error) { setError(error instanceof Error ? error.message : "댓글을 저장하지 못했습니다."); }
    finally { submitting.current = false; setBusy(false); }
  }}>
    <label>{label}<textarea autoFocus={autoFocus} maxLength={2000} value={text}
      onChange={(event) => setText(event.target.value)} rows={2} disabled={busy} /></label>
    {error && <p className="import-error" role="alert">{error}</p>}
    <button className="import-primary" disabled={busy || !text.trim()}>{action}</button>
  </form>;
}
