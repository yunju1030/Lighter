"use client";

import {
  Background, Handle, MarkerType, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider,
  useNodesInitialized, useReactFlow, useViewport,
  type Edge, type Node, type NodeProps, type Viewport, type XYPosition,
} from "@xyflow/react";
import { ChevronsUpDown, Expand, Focus, GripVertical, Minus, Plus } from "lucide-react";
import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, hide, offset, safePolygon, shift, size, useDismiss,
  useFloating, useFocus, useHover, useInteractions, useRole,
} from "@floating-ui/react";
import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ReviewRevisionPreview, type ReviewComparison } from "./review-revision-preview";
import { TeamCanvasCursors, usePublishTeamCursor } from "./team-presence";
import { FrameCommentCount } from "./team-comments";
import { ProjectPreview } from "./project-preview";
import { FigmaFrame } from "./figma-review";
import type { SavedProject } from "../lib/import-project";
import type { Screen, ScreenId } from "../lib/domain";
import type { CopyPatch } from "../lib/copy-suggestion";
import type { PickedPreviewElement, PreviewRect } from "../lib/preview-selection";
import type { CodeLink } from "../lib/journey-analysis";
import { edgeLabel } from "../lib/journey-layout";
import { cameraDuration } from "../lib/canvas-motion";
import { studioViewport, type StudioView } from "../lib/studio-viewport";
import "./review-canvas.css";

export const frameWidth = 480;
export type OpenFrame = { screenId: ScreenId; position: XYPosition; hash: string };
type ElementControls = {
  selectionMode: boolean;
  pickedId: number | null;
  patch?: CopyPatch;
  onComparisonResult: (patch: CopyPatch, accepted: boolean) => void;
  onPick: (screen: Screen, element: PickedPreviewElement) => void;
  onRect: (screenId: ScreenId, elementId: number, rect: PreviewRect | null) => void;
  onDismiss: () => void;
  editing: boolean;
  onApplyFinding?: (patch: CopyPatch) => Promise<boolean>;
};

type ScreenNode = Node<ElementControls & {
  screen: Screen;
  path: string;
  record: SavedProject;
  hash: string;
  select: (screenId: ScreenId) => void;
  navigate: (path: string, hash: string) => void;
  reportLinks: (screenId: ScreenId, paths: string[]) => void;
  routeDestination: boolean;
  stageLabel?: string;
  reviewFacts?: readonly { fact: string }[];
  openFrameReview: (screenId: ScreenId) => void;
  reviewComparison?: ReviewComparison;
  applyRevision: () => void;
  reviewApplyBlock?: string;
  focus: (screenId: ScreenId) => void;
  reportRoute: (screenId: ScreenId, path: string | null) => void;
}, "screen">;

const framePorts = [
  ["left", Position.Left], ["right", Position.Right], ["top", Position.Top], ["bottom", Position.Bottom],
] as const;

const sentenceSegmenter = new Intl.Segmenter("ko", { granularity: "sentence" });

function FrameReviewBadge({ label, items, openReview, comparison, editing, apply, applyBlock }: {
  label: string; items: readonly { fact: string }[]; openReview: () => void;
  comparison?: ReviewComparison; editing: boolean; apply: () => void; applyBlock?: string;
}) {
  const { zoom } = useViewport();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const { refs, floatingStyles, context, middlewareData, isPositioned } = useFloating({
    open, onOpenChange(next) {
      if (!next) setPinned(false);
      setOpen(next);
    }, placement: "top-end", strategy: "fixed",
    middleware: [offset(7), flip({ padding: 8 }), shift({ padding: 8 }), size({
      padding: 8, apply({ availableWidth, elements }) {
        elements.floating.style.maxWidth = `${Math.max(0, Math.min(comparison ? 380 : 520, availableWidth))}px`;
      },
    }), hide()],
    whileElementsMounted: (reference, floating, update) => autoUpdate(reference, floating, update, { animationFrame: true }),
  });
  const { setReference, setFloating } = refs;
  const hover = useHover(context, { enabled: !pinned, mouseOnly: true, handleClose: comparison ? safePolygon() : undefined });
  const focus = useFocus(context, { enabled: !pinned });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: pinned ? "dialog" : "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);
  const firstFact = items[0].fact;
  const summary = sentenceSegmenter.segment(firstFact).containing(0)?.segment.trim() || firstFact;
  return <>
    <button type="button" ref={setReference} className="frame-review-badge nodrag nopan"
      aria-label={`${label} 검토 항목 열기`} style={{
        transform: `scale(${1 / zoom})`,
        bottom: `calc(100% + ${6 / zoom}px)`,
      }} {...getReferenceProps({
        onClick(event) {
          event.stopPropagation();
          if (comparison) {
            setPinned(true);
            setOpen(true);
          } else {
            setOpen(false);
            openReview();
          }
        },
      })}>검토</button>
    {open && <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} disabled={!pinned}>
        <div ref={setFloating} className={comparison ? "frame-review-tooltip has-revision" : "frame-review-tooltip"}
          style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}
          {...getFloatingProps(pinned ? { "aria-label": "검토 수정안 비교" } : undefined)}>
          <div className="frame-review-summary"><span>{summary}</span>{items.length > 1 && <small>외 {items.length - 1}건</small>}</div>
          {comparison && <ReviewRevisionPreview comparison={comparison} pinned={pinned} editing={editing} apply={apply} applyBlock={applyBlock}
            review={() => { setPinned(false); setOpen(false); openReview(); }} />}
        </div>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}

const ScreenFrame = memo(function ScreenFrame({ data, selected }: NodeProps<ScreenNode>) {
  const { screen, path, record, hash, navigate, select, reportLinks } = data;
  return (
    <article className={`screen-frame imported-frame${selected ? " is-selected" : ""}${data.routeDestination ? " is-route-destination" : ""}`}>
      {!!data.reviewFacts?.length && <FrameReviewBadge key={data.reviewComparison?.revision.id ?? "inspection"} label={data.stageLabel ?? screen.title} items={data.reviewFacts}
        comparison={data.reviewComparison} editing={data.editing} apply={data.applyRevision} applyBlock={data.reviewApplyBlock} openReview={() => data.openFrameReview(screen.id)} />}
      <div className="frame-caption frame-drag">
        {!record.project.figma && <GripVertical aria-hidden="true" className="frame-grip" size={15} />}
        {data.stageLabel ? <button type="button" className="stage-focus nodrag nopan" title={screen.title}
          aria-label={data.stageLabel + " 화면 맞춤"} onClick={(event) => { event.stopPropagation(); data.focus(screen.id); }}>{data.stageLabel}</button>
          : <span title={screen.title}>{screen.title}</span>}
        <FrameCommentCount frameId={screen.id} focus={() => data.focus(screen.id)} />
        <code title={path}>{record.project.figma ? "Figma" : path.split("/").at(-1)}</code>
      </div>
      {record.project.figma ? <FigmaFrame record={record} activate={() => select(screen.id)} /> :
      <ProjectPreview record={record} path={path} hash={hash} title={screen.title} screenId={screen.id} navigate={navigate}
        onActivate={() => select(screen.id)} onLinks={(paths) => reportLinks(screen.id, paths)}
        onRoute={(path) => data.reportRoute(screen.id, path)}
        selectionMode={data.selectionMode} pickedId={data.pickedId} patch={data.patch}
        onComparisonResult={data.onComparisonResult}
        editing={data.editing} onApplyFinding={data.onApplyFinding}
        onPick={(element) => data.onPick(screen, element)}
        onRect={(id, rect) => data.onRect(screen.id, id, rect)} onDismiss={data.onDismiss} />}
      {framePorts.flatMap(([side, position]) => [
        <Handle key={`target-${side}`} id={`target-${side}`} type="target" position={position} isConnectable={false} />,
        <Handle key={`source-${side}`} id={`source-${side}`} type="source" position={position} isConnectable={false} />,
      ])}
    </article>
  );
}, (previous, next) => previous.data === next.data && previous.selected === next.selected);

const nodeTypes = { screen: ScreenFrame };
const zoomKeys = ["Meta", "Control"];

function CanvasGrid({ studio }: { studio: boolean }) {
  const { zoom } = useViewport();
  const gap = zoom < 0.35 ? 80 : zoom < 0.65 ? 44 : 23;
  return <Background color={studio ? "#c1cdd0" : "#DADDE4"} gap={gap} size={zoom < 0.35 ? 0.7 : 0.85} />;
}

function CanvasTools({ selectedId, frameView }: { selectedId: ScreenId; frameView?: (view: StudioView) => void }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow<ScreenNode>();
  const { zoom } = useViewport();
  const controls = <>
      <button type="button" className="icon-button" aria-label="축소" title="축소" onClick={() => void zoomOut()}><Minus size={16} /></button>
      <output aria-label="캔버스 배율">{Math.round(zoom * 100)}%</output>
      <button type="button" className="icon-button" aria-label="확대" title="확대" onClick={() => void zoomIn()}><Plus size={16} /></button>
      <span className="tool-divider" />
      {frameView ? <>
        <button type="button" className="frame-view-button" aria-label="선택 화면 실제 크기로 보기" title="선택 화면을 100% 크기로 보기"
          onClick={() => frameView("selected")}><Focus size={15} /><span>선택 100%</span></button>
        <button type="button" className="frame-view-button" aria-label="전체 보기" title="열린 화면 전체 보기"
          onClick={() => frameView("overview")}><Expand size={15} /><span>전체 보기</span></button>
      </> : <>
      <button type="button" className="icon-button" aria-label="전체 보기" title="전체 보기"
        onClick={() => void fitView({ padding: "24px", maxZoom: 1, duration: cameraDuration() })}><Expand size={16} /></button>
      <button type="button" className="icon-button" aria-label="선택 화면 맞춤" title="선택 화면 맞춤"
        onClick={() => void fitView({ nodes: [{ id: selectedId }], padding: "18px", maxZoom: 1.2, duration: cameraDuration() })}><Focus size={16} /></button>
      </>}
  </>;
  return frameView
    ? <div className="canvas-tools studio-view-tools" role="group" aria-label="캔버스 보기 도구">{controls}</div>
    : <Panel position="bottom-center" className="canvas-tools" role="group" aria-label="캔버스 보기 도구">{controls}</Panel>;
}

function FlowCanvas({ record, frames, selectedId, focusRequest, links, reportLinks, select, navigate, move,
  codeLinks, stageLabels, reviewItems, openFrameReview, reviewComparison, applyRevision, reviewApplyBlock, focus, openEvidence,
  initialViewport, dockHost, previewMove, saveViewport, selectionMode, pickedId, patch, onComparisonResult,
  onPick, onRect, onDismiss, editing, onApplyFinding }: ElementControls & {
  record: SavedProject;
  frames: OpenFrame[];
  selectedId: ScreenId;
  focusRequest: { screenId?: ScreenId; overview?: boolean; viewport?: Viewport } | null;
  codeLinks?: CodeLink[];
  stageLabels?: Partial<Record<ScreenId, string>>;
  reviewItems?: ReadonlyMap<ScreenId, readonly { fact: string }[]>;
  openFrameReview: ScreenNode["data"]["openFrameReview"];
  reviewComparison?: { screenId: ScreenId; comparison: ReviewComparison };
  applyRevision: () => void;
  reviewApplyBlock?: string;
  focus: ScreenNode["data"]["focus"];
  openEvidence: (edge: CodeLink) => void;
  links: Partial<Record<ScreenId, string[]>>;
  reportLinks: ScreenNode["data"]["reportLinks"];
  select: ScreenNode["data"]["select"];
  navigate: ScreenNode["data"]["navigate"];
  move: (positions: Partial<Record<ScreenId, XYPosition>>) => void;
  initialViewport?: Viewport;
  dockHost?: HTMLDivElement | null;
  previewMove?: (positions: Partial<Record<ScreenId, XYPosition>>) => void;
  saveViewport: (viewport: Viewport) => void;
}) {
  const { project } = record;
  const studio = !project.figma;
  const [activeRoute, setActiveRoute] = useState<string | null>(null);
  const [previewRoute, setPreviewRoute] = useState<{ from: ScreenId; path: string } | null>(null);
  const [dragPositions, setDragPositions] = useState<Partial<Record<ScreenId, XYPosition>>>({});
  // Controlled React Flow nodes lose their measured height and handle bounds
  // on replacement unless the dimensions changes are carried forward.
  const [measurements, setMeasurements] = useState<Partial<Record<ScreenId, ScreenNode["measured"]>>>({});
  const dragging = useRef(false);
  const pointerGesture = useRef<number | null>(null);
  const [shieldPreviews, setShieldPreviews] = useState(false);

  useEffect(() => {
    function release(event: PointerEvent | FocusEvent) {
      if (event instanceof PointerEvent && event.pointerId !== pointerGesture.current) return;
      if (pointerGesture.current === null) return;
      pointerGesture.current = null;
      setShieldPreviews(false);
    }
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("blur", release);
    };
  }, []);

  const followLink = useCallback((path: string, hash: string) => {
    if (pointerGesture.current === null && !dragging.current) navigate(path, hash);
  }, [navigate]);

  const reportRoute = useCallback((from: ScreenId, path: string | null) => {
    if (path && (dragging.current || pointerGesture.current !== null)) return;
    setPreviewRoute((previous) => {
      if (!path) return previous?.from === from ? null : previous;
      return previous?.from === from && previous.path === path ? previous : { from, path };
    });
  }, []);
  const { fitView, getViewport, getInternalNode, getNodesBounds, setViewport, viewportInitialized, screenToFlowPosition } = useReactFlow<ScreenNode>();
  const nodesReady = useNodesInitialized();
  const pane = useRef<HTMLDivElement>(null);
  const publishCursor = usePublishTeamCursor();
  useEffect(() => () => publishCursor?.(null), [publishCursor]);
  const pendingViewport = useRef<Viewport | null>(null);
  const saveViewportOnExit = useEffectEvent(() => {
    if (pendingViewport.current) saveViewport(pendingViewport.current);
  });
  useEffect(() => {
    // React Flow can delay onMoveEnd past a quick reload after a gesture.
    const onPageHide = () => saveViewportOnExit();
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  function frameView(view: StudioView, id = selectedId, duration = cameraDuration()) {
    if (!pane.current || !viewportInitialized || !nodesReady) return false;
    const ids = frames.map(frame => frame.screenId);
    if (!ids.length || !ids.includes(id) || ids.some(key => !getInternalNode(key)?.measured.height)) return false;
    const { width, height } = pane.current.getBoundingClientRect();
    if (!width || !height) return false;
    const viewport = studioViewport({ width, height }, getNodesBounds(ids), getNodesBounds([id]), view);
    void setViewport(viewport, { duration });
    return true;
  }
  const cameraStarted = useRef(false);
  const lastRequest = useRef<typeof focusRequest>(null);
  const syncCamera = useEffectEvent(() => {
    if (cameraStarted.current && lastRequest.current === focusRequest) return;
    if (studio) {
      if (!nodesReady || !viewportInitialized) return;
      const restore = focusRequest?.viewport ?? (!cameraStarted.current && !focusRequest?.screenId && !focusRequest?.overview ? initialViewport : undefined);
      if (focusRequest?.viewport) void setViewport(focusRequest.viewport);
      const view = focusRequest?.overview ? "overview" : focusRequest?.screenId ? "selected" : "entry";
      if (!restore && !frameView(view, focusRequest?.screenId, cameraStarted.current ? cameraDuration() : 0)) return;
    } else if (focusRequest) {
      void fitView({ nodes: focusRequest.screenId ? [{ id: focusRequest.screenId }] : undefined,
        maxZoom: 1, padding: "24px", duration: cameraDuration() });
    }
    lastRequest.current = focusRequest;
    cameraStarted.current = true;
  });
  useEffect(() => {
    syncCamera();
  }, [focusRequest, nodesReady, viewportInitialized, measurements]);

  const { byId, byPath } = useMemo(() => {
    const filePaths = new Map(project.files.map((file) => [file.id, file.path]));
    const pagePaths = new Map(project.pages.map((page) => [page.id, filePaths.get(page.entryFileId) ?? ""]));
    const byId = new Map(project.screens.map((screen) => [screen.id, {
      screen, path: pagePaths.get(screen.pageId) ?? "",
    }]));
    const byPath = new Map([...byId].map(([id, data]) => [data.path, id]));
    return { byId, byPath };
  }, [project]);

  const liveFrames = frames.map((frame) => {
    const position = dragPositions[frame.screenId];
    return position ? { ...frame, position } : frame;
  });
  const openFrames = new Map(liveFrames.map((frame) => [frame.screenId, frame]));
  const routes = codeLinks
    ? codeLinks.flatMap((edge) => edge.to ? [{ id: edge.id, from: edge.from, to: edge.to, evidence: edge }] : [])
    : frames.flatMap(({ screenId }) => (links[screenId] ?? []).flatMap((path) => {
      const to = byPath.get(path);
      return to ? [{ id: `${screenId}/${to}`, from: screenId, to, evidence: undefined }] : [];
    }));
  const previewTarget = previewRoute && byPath.get(previewRoute.path);
  const previewEdge = previewTarget && routes.find(({ from, to }) => from === previewRoute?.from && to === previewTarget)?.id;
  const litRoute = previewEdge ?? activeRoute;
  const routeDestination = previewEdge ? previewTarget || undefined
    : codeLinks ? codeLinks.find(({ id }) => id === activeRoute)?.to
    : activeRoute?.slice(activeRoute.indexOf("/") + 1);
  const edges: Edge[] = routes.flatMap(({ id, from, to, evidence }) => {
    const source = openFrames.get(from);
    const destination = openFrames.get(to);
    if (!source || !destination || from === to) return [];
    const dx = destination.position.x - source.position.x;
    const dy = destination.position.y - source.position.y;
    const vertical = Math.abs(dy) > Math.abs(dx);
    const [exit, entry] = vertical ? (dy >= 0 ? ["bottom", "top"] : ["top", "bottom"])
      : (dx >= 0 ? ["right", "left"] : ["left", "right"]);
    const lit = litRoute === id;
    const className = [lit ? "is-lit-route" : "", evidence?.role === "branch" ? "is-branch-route" : "",
      evidence?.condition ? "is-conditional-route" : ""].join(" ");
    return [{
      id, source: from, target: to, sourceHandle: `source-${exit}`, targetHandle: `target-${entry}`,
      type: "smoothstep", selected: activeRoute === id, className, zIndex: lit ? 1 : 0,
      label: evidence?.role === "branch" ? evidence.trigger : undefined,
      ariaLabel: evidence ? `${evidence.trigger} · ${edgeLabel(evidence)} · 근거 보기`
        : `${byId.get(from)?.screen.title}에서 ${byId.get(to)?.screen.title}(으)로 이동하는 HTML 링크`,
      markerEnd: { type: MarkerType.ArrowClosed, color: "#A2AAB7", width: 13, height: 13 },
    }];
  });
  const nodeData = useMemo(() => new Map(frames.map(({ screenId, hash }) => {
    const { screen, path } = byId.get(screenId)!;
    return [screenId, {
      selectionMode, pickedId: selectedId === screenId ? pickedId : null,
      patch: patch?.target.screenId === screenId ? patch : undefined,
      onComparisonResult, onPick, onRect, onDismiss, editing, onApplyFinding,
      screen, path, record, hash, select, navigate: followLink, reportLinks, reportRoute, routeDestination: routeDestination === screenId,
      stageLabel: stageLabels?.[screenId], reviewFacts: reviewItems?.get(screenId), openFrameReview, focus, applyRevision, reviewApplyBlock,
      reviewComparison: reviewComparison?.screenId === screenId ? reviewComparison.comparison : undefined,
    } satisfies ScreenNode["data"]];
  })), [frames, byId, selectionMode, selectedId, pickedId, patch, onComparisonResult, onPick, onRect, onDismiss,
    editing, onApplyFinding, record, select, followLink, reportLinks, reportRoute, routeDestination, stageLabels, reviewItems, openFrameReview, reviewComparison, applyRevision, reviewApplyBlock, focus]);
  const nodes: ScreenNode[] = liveFrames.map(({ screenId, position }) => ({
    id: screenId, type: "screen", position, width: frameWidth, dragHandle: ".frame-drag",
    selected: selectedId === screenId, zIndex: selectedId === screenId ? 3 : 2,
    measured: measurements[screenId],
    ariaLabel: nodeData.get(screenId)!.screen.title, data: nodeData.get(screenId)!,
  }));

  return (
    <ReactFlow ref={pane}
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} onlyRenderVisibleElements={false}
      zIndexMode="manual"
      className={[studio && "review-canvas", shieldPreviews && "is-canvas-gesture"].filter(Boolean).join(" ")}
      onPointerMoveCapture={publishCursor ? (event) => {
        if (event.isPrimary && event.pointerType !== "touch" && event.target instanceof Element &&
            event.target.closest(".react-flow") === event.currentTarget) {
          publishCursor(screenToFlowPosition({ x: event.clientX, y: event.clientY }));
        }
      } : undefined}
      onPointerLeave={publishCursor ? () => publishCursor(null) : undefined}
      onPointerDownCapture={(event) => {
        if (event.button !== 0 || pointerGesture.current !== null || !(event.target instanceof Element) ||
            !(event.target.matches(".react-flow__pane") || event.target.closest(".frame-drag"))) return;
        // An iframe is a separate event boundary. Keep a canvas drag in this document
        // even when the pointer later crosses an embedded preview.
        pointerGesture.current = event.pointerId;
        setShieldPreviews(true);
        setPreviewRoute(null);
      }}
      onNodeDragStart={() => {
        dragging.current = true;
        setPreviewRoute(null);
      }}
      onNodeDragStop={() => { dragging.current = false; }}
      onNodesChange={(changes) => {
        const positions: Partial<Record<ScreenId, XYPosition>> = {};
        const finished: Partial<Record<ScreenId, XYPosition>> = {};
        const resized: typeof measurements = {};
        for (const change of changes) {
          if (change.type === "position" && change.position) {
            const id = change.id as ScreenId;
            if (change.dragging) positions[id] = change.position;
            else finished[id] = change.position;
          }
          if (change.type === "dimensions" && change.dimensions) resized[change.id as ScreenId] = change.dimensions;
          if (change.type === "select" && change.selected && change.id !== selectedId) select(change.id as ScreenId);
        }
        if (Object.keys(resized).length) setMeasurements((previous) => ({ ...previous, ...resized }));
        if (Object.keys(positions).length) {
          setDragPositions((previous) => ({ ...previous, ...positions }));
          previewMove?.(positions);
        }
        if (Object.keys(finished).length) {
          move(finished);
          setDragPositions((previous) => {
            const next = { ...previous };
            for (const id of Object.keys(finished) as ScreenId[]) delete next[id];
            return next;
          });
        }
      }}
      onNodeClick={(_, node) => select(node.data.screen.id)}
      onEdgesChange={(changes) => {
        const edgeChanges = [...changes];
        const selected = edgeChanges.find((change) => change.type === "select" && change.selected);
        if (selected?.type === "select") setActiveRoute(selected.id);
        else if (edgeChanges.some((change) => change.type === "select" && change.id === activeRoute)) setActiveRoute(null);
      }}
      onEdgeClick={(_, edge) => {
        const evidence = codeLinks?.find(({ id }) => id === edge.id);
        if (evidence) openEvidence(evidence);
      }}
      onPaneClick={() => setActiveRoute(null)}
      onMove={(_, viewport) => { pendingViewport.current = viewport; }}
      onMoveEnd={(_, viewport) => {
        if (dragging.current) return;
        const current = getViewport();
        if (viewport.x !== current.x || viewport.y !== current.y || viewport.zoom !== current.zoom) return;
        pendingViewport.current = null;
        saveViewport(viewport);
      }}
      defaultViewport={initialViewport}
      fitView={!studio && !initialViewport} fitViewOptions={{ padding: "24px", maxZoom: 1 }}
      minZoom={0.01} maxZoom={2}
      nodeDragThreshold={0} nodesConnectable={false} elementsSelectable multiSelectionKeyCode={null} deleteKeyCode={null}
      autoPanOnNodeDrag={false}
      panOnScroll zoomOnScroll={false} zoomActivationKeyCode={zoomKeys} zoomOnDoubleClick={false}
      forceColorMode="light" proOptions={{ hideAttribution: true }}
      aria-label="사용자 동선 캔버스"
    >
      <CanvasGrid studio={studio} />
      {publishCursor && <TeamCanvasCursors />}
      {studio
        ? dockHost && createPortal(<CanvasTools selectedId={selectedId} frameView={frameView} />, dockHost)
        : <CanvasTools selectedId={selectedId} />}
      <MiniMap pannable zoomable nodeStrokeWidth={0} nodeBorderRadius={4}
        nodeColor={(node) => studio ? (node.selected || node.id === routeDestination ? "#338987" : "#adbfc6")
          : node.id === routeDestination ? "#5A91C5" : node.selected ? "#7F8B9D" : "#D5DAE2"}
        ariaLabel="동선 미니맵" />
    </ReactFlow>
  );
}

export function JourneyCanvas(props: Parameters<typeof FlowCanvas>[0]) {
  return <ReactFlowProvider><FlowCanvas {...props} /></ReactFlowProvider>;
}

export function CanvasHint() {
  return <span className="canvas-hint"><ChevronsUpDown size={14} /> 드래그로 이동 · Ctrl/⌘ + 스크롤로 확대</span>;
}
