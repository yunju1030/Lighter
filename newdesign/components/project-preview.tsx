"use client";
import { PersonalPreviewMarkers, usePersonalReview } from "./personal-review";

import { memo, useCallback, useEffect, useEffectEvent, useRef, useState, type Ref } from "react";
import type { SavedProject } from "../lib/import-project";
import { previewDocument } from "../lib/preview-document";
import type { CopyPatch } from "../lib/copy-suggestion";
import { prepareCopyPatch } from "../lib/source-copy";
import { isPreviewElementId, isPreviewRect, type PickedPreviewElement, type PreviewRect } from "../lib/preview-selection";
import type { ScreenId } from "../lib/domain";
import { isCommentPoint, isCommentViewport, type CommentViewport } from "../lib/team-comments";
import { TeamFrameCursors, usePublishTeamCursor } from "./team-presence";
import { PreviewCommentPins, useTeamComments } from "./team-comments";
import { CancellationMarker, readFindingLayout, type FindingLayout } from "./cancellation-marker";

let engine: Promise<string> | undefined;
function previewEngine() {
  engine ??= fetch("/preview-engine").then((response) => {
    if (!response.ok) throw new Error("Preview engine unavailable");
    return response.text();
  }).catch((error: unknown) => {
    engine = undefined;
    throw error;
  });
  return engine;
}

// Geometry updates can re-render a React Flow node. Keep its browsing context isolated.
const PreviewFrame = memo(function PreviewFrame({ frame, title, markup, onLoad }: {
  frame: Ref<HTMLIFrameElement>; title: string; markup: string; onLoad: () => void;
}) {
  return <iframe ref={frame} title={`${title} 미리보기`} className="project-preview nodrag nopan nowheel"
    sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={markup} onLoad={onLoad} />;
});

export function ProjectPreview({ record, path, hash, title, screenId, navigate, onActivate, onLinks, onRoute, selectionMode, pickedId, onPick, onRect, onDismiss, patch, onComparisonResult, editing, onApplyFinding }: {
  record: SavedProject; path: string; hash: string; title: string; screenId: ScreenId; onActivate: () => void; onLinks: (paths: string[]) => void;
  navigate: (path: string, hash: string) => void;
  onRoute: (path: string | null) => void;
  selectionMode: boolean;
  patch?: CopyPatch;
  onComparisonResult: (patch: CopyPatch, accepted: boolean) => void;
  pickedId: number | null;
  onPick: (element: PickedPreviewElement) => void;
  onRect: (elementId: number, rect: PreviewRect | null) => void;
  onDismiss: () => void;
  editing: boolean;
  onApplyFinding?: (patch: CopyPatch) => Promise<boolean>;
}) {
  const [result, setResult] = useState<(Awaited<ReturnType<typeof previewDocument>> & {
    channel: string; versionId: typeof versionId;
  }) | "error" | null>(null);
  const workingSource = usePersonalReview()?.workingSource;
  const comments = useTeamComments();
  const publishCursor = usePublishTeamCursor();
  const commentMode = comments?.mode ?? false;
  const observeComments = !!comments;
  const lastCommentViewport = useRef<{ channel: string; viewport: CommentViewport } | null>(null);
  const [commentViewport, setCommentViewport] = useState<{ channel: string; viewport: CommentViewport } | null>(null);
  const revealThread = comments?.panel?.kind === "thread" && comments.panel.frameId === screenId && comments.panel.reveal
    ? comments.threads.find(({ id }) => id === (comments.panel?.kind === "thread" ? comments.panel.id : null)) : undefined;
  const revealPanel = revealThread ? comments?.panel : null;
  const [scriptLimited, setScriptLimited] = useState(false);
  const [retry, setRetry] = useState(0);
  const versionId = record.project.files.find((file) => file.path === path)?.workingVersionId;
  const frame = useRef<HTMLIFrameElement>(null);
  const dependencies = useRef<{ path: string; retry: number; versions: Map<string, string | undefined> } | null>(null);
  const currentChannel = useRef<string | null>(null);
  const pendingComparison = useRef<{ id: string; finish: (accepted: boolean) => void } | null>(null);
  const [findingLayout, setFindingLayout] = useState<{ channel: string; entries: FindingLayout[] } | null>(null);
  const restoreDialog = useRef<{ sourceVersion: string; offset: number; elementId: number } | null>(null);

  const handleComments = useEffectEvent((data: Record<string, unknown>) => {
    if (!comments) return;
    if (data.type === "comment-viewport" && typeof data.channel === "string" && isCommentViewport(data.viewport)) {
      const next = { channel: data.channel, viewport: data.viewport };
      lastCommentViewport.current = next;
      setCommentViewport(next);
    }
    if (data.type === "team-cursor-point" && isCommentPoint(data.point)) {
      publishCursor?.({ ...data.point, frameId: screenId });
    }
    if (data.type === "team-cursor-leave") publishCursor?.(null, screenId);
    if (data.type === "comment-point" && comments.mode && isCommentPoint(data.point)) {
      comments.show({ kind: "draft", frameId: screenId, point: data.point });
    }
    if (data.type === "comment-outside" && comments.panel) comments.show(null);
    if (data.type === "comment-escape") comments.escape();
  });
  const reportLinks = useEffectEvent(onLinks);
  const activate = useEffectEvent(onActivate);
  const follow = useEffectEvent(navigate);
  const reportRoute = useEffectEvent((path: unknown) => {
    if (path === undefined) onRoute(null);
    else if (typeof path === "string" && result && result !== "error" && result.pageLinks.includes(path)) onRoute(path);
  });
  const handleElement = useEffectEvent((data: Record<string, unknown>, iframe: HTMLIFrameElement) => {
    if (!selectionMode) return;
    if (data.type === "element-dismiss") onDismiss();
    if (!isPreviewElementId(data.id) || !isPreviewRect(data.rect)) return;
    if (data.type === "element-rect") onRect(data.id, data.rect);
    if (data.type !== "element-pick" || typeof data.text !== "string" || data.text.length > 4000 ||
        !data.text.trim() || typeof data.keyboard !== "boolean" ||
        (data.source !== null && !isPreviewElementId(data.source))) return;
    const source = result && result !== "error" && isPreviewElementId(data.source)
      ? result.sources[data.source] : undefined;
    const context = typeof data.context === "string" ? data.context.slice(0, 350) : "";
    let destination = "";
    if (typeof data.link === "string" && data.link.length < 2048) {
      try {
        const link = JSON.parse(data.link);
        const file = record.project.files.find((item) => item.path === link?.path);
        const page = record.project.pages.find((item) => item.entryFileId === file?.id);
        if (page) destination = `연결 페이지 제목: ${page.title.slice(0, 150)}`;
      } catch {
        // Ignore unsupported destinations.
      }
    }
    const id = data.id;
    onPick({
      id, text: data.text, context: [context, destination].filter(Boolean).join("\n"), source: source?.text === data.text ? source.location : null,
      rect: data.rect, frame: iframe, keyboard: data.keyboard,
      restoreFocus: () => iframe.contentWindow?.postMessage({ channel: currentChannel.current, type: "element-focus", id }, "*"),
    });
  });

  const compile = useEffectEvent((channel: string) => previewEngine().then((source) =>
    previewDocument(record, path, channel, source)));
  const prepare = useEffectEvent((patch: CopyPatch) => prepareCopyPatch(record, patch));
  const reportComparison = useEffectEvent(onComparisonResult);

  useEffect(() => {
    const files = new Map(record.project.files.map((file) => [file.path, file.workingVersionId]));
    const previous = dependencies.current;
    if (previous?.path === path && previous.retry === retry &&
        [...previous.versions].every(([name, version]) => files.get(name) === version)) return;
    let active = true;
    const channel = crypto.randomUUID();
    void compile(channel).then(
      (preview) => {
        if (!active) return;
        dependencies.current = { path, retry, versions: new Map(preview.dependencies.map((name) => [name, files.get(name)])) };
        currentChannel.current = channel;
        setResult({ ...preview, channel, versionId });
        reportLinks(preview.pageLinks);
      },
      () => { if (active) setResult("error"); },
    );
    return () => { active = false; };
  }, [path, versionId, retry, record.project.files]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      const iframe = frame.current;
      if (!iframe || event.source !== iframe.contentWindow || event.origin !== "null" ||
          !event.data || typeof event.data !== "object" || event.data.channel !== currentChannel.current) return;
      const pending = pendingComparison.current;
      if (event.data.type === "copy-preview-result" && pending && event.data.requestId === pending.id &&
          typeof event.data.accepted === "boolean") pending.finish(event.data.accepted);
      if (event.data.type === "finding-layout" && Array.isArray(event.data.entries) && event.data.entries.length <= 20) {
        const entries = (event.data.entries as unknown[]).map(readFindingLayout).filter((item): item is FindingLayout => !!item);
        setFindingLayout({ channel: event.data.channel, entries });
      }
      handleComments(event.data);
      handleElement(event.data, iframe);
      if (event.data.type === "select") activate();
      if (event.data.type === "route-focus") reportRoute(event.data.path);
      if (event.data.type === "limited") setScriptLimited(true);
      if (event.data.type !== "page" || typeof event.data.path !== "string") return;
      try {
        const link = JSON.parse(event.data.path);
        if (typeof link.path === "string") follow(link.path, typeof link.hash === "string" ? link.hash : "");
      } catch {
        // Ignore messages outside the preview protocol.
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);

  const channel = result && result !== "error" ? result.channel : null;
  const loadedVersion = result && result !== "error" ? result.versionId : null;
  const onLoad = useCallback(() => {
    const preview = frame.current?.contentWindow;
    preview?.postMessage({ channel, type: "selection-mode", enabled: selectionMode, id: pickedId }, "*");
    if (hash) preview?.postMessage({ channel, type: "hash", hash }, "*");
    if (observeComments) {
      const previous = lastCommentViewport.current;
      preview?.postMessage({ channel, type: "comments-observe", enabled: commentMode,
        restore: previous && previous.channel !== channel ? { x: previous.viewport.x, y: previous.viewport.y } : undefined }, "*");
    }
    const restore = restoreDialog.current;
    if (restore && loadedVersion === versionId && restore.sourceVersion !== loadedVersion) {
      preview?.postMessage({ channel, type: "restore-dialog", id: restore.offset, elementId: restore.elementId }, "*");
      restoreDialog.current = null;
    }
  }, [channel, commentMode, hash, loadedVersion, observeComments, pickedId, selectionMode, versionId]);
  const sendMode = useEffectEvent(() => {
    if (channel) frame.current?.contentWindow?.postMessage({
      channel, type: "selection-mode", enabled: selectionMode, id: pickedId,
    }, "*");
  });
  const sendHash = useEffectEvent(() => {
    if (hash && channel) frame.current?.contentWindow?.postMessage({ channel, type: "hash", hash }, "*");
  });

  useEffect(() => {
    if (channel && observeComments) frame.current?.contentWindow?.postMessage({ channel, type: "comments-observe", enabled: commentMode }, "*");
  }, [channel, commentMode, observeComments]);
  const sendReveal = useEffectEvent(() => {
    if (channel && revealThread) frame.current?.contentWindow?.postMessage({
      channel, type: "comments-reveal", x: revealThread.x, y: revealThread.y,
    }, "*");
  });
  useEffect(() => { if (revealPanel) sendReveal(); }, [channel, revealPanel]);
  useEffect(() => { sendMode(); }, [channel, selectionMode, pickedId]);
  useEffect(() => { sendHash(); }, [channel, hash]);
  useEffect(() => {
    const target = frame.current?.contentWindow;
    if (!channel || !target) return;
    const id = crypto.randomUUID();
    function reset() { target?.postMessage({ channel, type: "copy-preview", requestId: id, id: null }, "*"); }
    if (!patch) { reset(); return; }

    let active = true;
    const candidate = patch;
    function finish(accepted: boolean) {
      if (!active) return;
      pendingComparison.current = null;
      window.clearTimeout(timeout);
      if (!accepted) reset();
      reportComparison(candidate, accepted);
    }
    const timeout = window.setTimeout(() => {
      finish(false);
      active = false;
    }, 3000);
    pendingComparison.current = { id, finish };
    void prepare(candidate).then((change) => {
      if (!active || currentChannel.current !== channel) return;
      if (!change) { finish(false); return; }
      target.postMessage({ channel, type: "copy-preview", requestId: id, id: candidate.target.elementId,
        original: change.originalText, preview: change.previewText }, "*");
    }, () => finish(false));
    return () => {
      active = false;
      pendingComparison.current = null;
      window.clearTimeout(timeout);
    };
  }, [channel, patch]);

  if (result === "error") return (
    <div className="preview-status nodrag nopan nowheel">
      <p role="alert">미리보기를 표시하지 못했습니다. 작업 사본의 저장 상태는 아래 상태 표시를 확인해 주세요.</p>
      <button type="button" className="import-secondary" onClick={() => setRetry((count) => count + 1)}>미리보기 다시 시도</button>
    </div>
  );
  if (!result) return <p className="preview-status" role="status">페이지 미리보기 준비 중</p>;
  return (
    <>
      <div className="preview-stage">
        <PreviewFrame frame={frame} title={title} markup={result.markup} onLoad={onLoad} />
        {result.versionId === versionId && (workingSource || record.project.files.some((file) => file.path === path &&
          record.project.versions.find(({ id }) => id === file.originalVersionId)?.bytesRef ===
          record.project.versions.find(({ id }) => id === file.workingVersionId)?.bytesRef)) &&
          <PersonalPreviewMarkers frame={frame} channel={result.channel} screen={screenId} />}
        {observeComments && commentViewport &&
          <PreviewCommentPins frameId={screenId} viewport={commentViewport.viewport} />}
        {publishCursor && commentViewport && <TeamFrameCursors frameId={screenId} viewport={commentViewport.viewport} />}
        {onApplyFinding && findingLayout?.channel === result.channel && <div className="preview-finding-layer">
          {findingLayout.entries.map((layout) => {
            const finding = result.findings[layout.id];
            if (!finding || finding.target.versionId !== versionId || layout.actions[layout.selected].text !== finding.target.before) return null;
            return <CancellationMarker key={`${versionId}:${layout.id}`} finding={finding} layout={layout} record={record}
              editing={editing} apply={(patch) => {
                const pending = { sourceVersion: patch.target.versionId, offset: finding.dialogOffset, elementId: patch.target.elementId };
                restoreDialog.current = pending;
                void onApplyFinding(patch).then((saved) => {
                  if (!saved && restoreDialog.current === pending) restoreDialog.current = null;
                });
              }} />;
          })}
        </div>}
      </div>
      {(result.limited || scriptLimited) &&
        <p className="preview-limitation" role="status">외부 리소스 또는 지원 범위 밖의 동작은 미리보기에서 제한됩니다.</p>}
    </>
  );
}
