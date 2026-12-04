"use client";

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, hide, offset, safePolygon, shift, size, useDismiss, useFloating,
  useHover, useInteractions, useRole,
} from "@floating-ui/react";
import { CircleAlert, X } from "lucide-react";
import { useReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { CancellationFinding } from "../lib/cancellation-finding";
import type { CopyPatch } from "../lib/copy-suggestion";
import type { SavedProject } from "../lib/import-project";
import { isPreviewElementId, isPreviewRect, type PreviewRect } from "../lib/preview-selection";
import { requestCopySuggestion } from "../lib/request-copy-suggestion";
import { prepareCopyPatch } from "../lib/source-copy";
import { cameraDuration } from "../lib/canvas-motion";

type Action = { text: string; color: string; background: string; borderColor: string };
export type FindingLayout = { id: number; rect: PreviewRect; selected: number; actions: Action[] };
const color = /^(?:rgba?\([0-9.,% /]+\)|color\([a-z0-9.-]+ [0-9.,% /]+\))$/i;
export function readFindingLayout(value: unknown): FindingLayout | undefined {
  if (!value || typeof value !== "object") return;
  const { id, rect, selected, actions } = value as Partial<FindingLayout>;
  if (!isPreviewElementId(id) || !rect || !isPreviewRect(rect) || !isPreviewElementId(selected) ||
      !Array.isArray(actions) || actions.length > 12 || selected >= actions.length) return;
  if (!actions.every((action) => typeof action?.text === "string" && action.text.length <= 4000 &&
      [action.color, action.background, action.borderColor].every((value) => typeof value === "string" &&
        value.length <= 110 && color.test(value)))) return;
  return { id, rect, selected, actions };
}

export function CancellationMarker({ finding, layout, record, editing, apply }: {
  finding: CancellationFinding;
  layout: FindingLayout;
  record: SavedProject;
  editing: boolean;
  apply: (patch: CopyPatch) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [original, setOriginal] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [draft, setDraft] = useState(/(?:lose|give\s+up|forfeit|miss\s+out)/i.test(finding.target.before)
    ? "Cancel membership" : "멤버십 해지하기");
  const [result, setResult] = useState<{
    patch: CopyPatch; change: Awaited<ReturnType<typeof prepareCopyPatch>>;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const { getViewport, setViewport } = useReactFlow();
  const patch = useMemo(() => ({ target: finding.target, text: draft }), [finding.target, draft]);
  const prepare = useEffectEvent((next: CopyPatch) => prepareCopyPatch(record, next));

  useEffect(() => {
    if (!open) return;
    let active = true;
    void prepare(patch).then(
      (change) => { if (active) setResult({ patch, change }); },
      () => { if (active) setResult({ patch, change: null }); },
    );
    return () => { active = false; };
  }, [open, patch]);
  useEffect(() => () => activeRequest.current?.abort(), []);

  function close() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setBusy(false);
    setMessage("");
    setPinned(false);
    setCodeOpen(false);
    setOriginal(false);
    setOpen(false);
  }
  const [boundary, setBoundary] = useState<HTMLElement>();
  const { refs, context, floatingStyles, isPositioned, middlewareData, placement } = useFloating({
    open,
    placement: "right-start",
    strategy: "fixed",
    onOpenChange(next, _event, reason) {
      if (!next && (reason === "escape-key" || reason === "outside-press")) close();
      else if (next || !pinned) {
        if (!next) { setOriginal(false); setCodeOpen(false); }
        setOpen(next);
      }
    },
    middleware: [
      offset(9), flip({ boundary, padding: 10, fallbackPlacements: ["left-start", "top", "bottom"] }),
      shift({ boundary, padding: 10 }),
      size({ boundary, padding: 10, apply({ availableWidth, availableHeight, elements }) {
        elements.floating.style.maxWidth = `${Math.max(0, Math.min(310, availableWidth))}px`;
        elements.floating.style.setProperty("--card-height", `${Math.max(0, Math.min(460, availableHeight))}px`);
      } }),
      hide({ boundary }),
    ],
    whileElementsMounted: (reference, element, update) => autoUpdate(reference, element, update, { animationFrame: true }),
  });
  const { setReference, setPositionReference, setFloating, domReference } = refs;
  const boxForAction = useCallback((node: HTMLButtonElement) => {
    const marker = node.getBoundingClientRect();
    const scale = marker.width / node.offsetWidth;
    const width = Math.max(marker.width, layout.rect.width * scale + marker.width / 2);
    const height = Math.max(marker.height, layout.rect.height * scale);
    return new DOMRect(marker.right - width, marker.top + (marker.height - height) / 2, width, height);
  }, [layout.rect.height, layout.rect.width]);
  const setAnchor = useCallback((node: HTMLButtonElement | null) => {
    setReference(node);
    if (!node) return;
    setBoundary(node.closest<HTMLElement>(".canvas-surface") ?? undefined);
    setPositionReference({ contextElement: node, getBoundingClientRect: () => boxForAction(node) });
  }, [boxForAction, setPositionReference, setReference]);
  const hover = useHover(context, { enabled: !pinned, delay: { open: 90, close: 125 }, handleClose: safePolygon({ buffer: 10 }) });
  const dismiss = useDismiss(context, {
    outsidePressEvent: "click",
    outsidePress: (event) => !(event.target instanceof Element &&
      event.target.closest(".canvas-tools, .frame-drag, .react-flow__minimap")),
  });
  const role = useRole(context, { role: "dialog" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, dismiss, role]);
  const resultForPatch = result?.patch === patch ? result : null;
  const change = resultForPatch?.change;

  function pinMarker(anchor: HTMLButtonElement) {
    setPinned(true);
    setOpen(true);
    if (!boundary || pinned) return;
    const canvas = boundary.getBoundingClientRect();
    const action = boxForAction(anchor);
    const cardWidth = Math.min(310, canvas.width * 0.54);
    const card = refs.floating.current?.getBoundingClientRect();
    if (isPositioned && card && card.width >= cardWidth &&
        card.left >= canvas.left && card.right <= canvas.right &&
        card.top >= canvas.top && card.bottom <= canvas.bottom &&
        action.left >= canvas.left && action.right <= canvas.right &&
        action.top >= canvas.top && action.bottom <= canvas.bottom) return;
    const rightShift = Math.min(0, canvas.right - 24 - cardWidth - action.right);
    const leftShift = Math.max(0, canvas.left + 24 + cardWidth - action.left);
    const dx = canvas.width < action.width + cardWidth + 32 ? 0
      : Math.abs(rightShift) <= Math.abs(leftShift) ? rightShift : leftShift;
    const margin = 36;
    const dy = action.top < canvas.top + margin ? canvas.top + margin - action.top
      : action.bottom > canvas.bottom - margin ? canvas.bottom - margin - action.bottom : 0;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    const viewport = getViewport();
    void setViewport(
      { ...viewport, x: viewport.x + dx, y: viewport.y + dy },
      { duration: cameraDuration(), interpolate: "linear" },
    );
  }

  async function refine() {
    if (activeRequest.current || !pinned || editing) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const answer = await requestCopySuggestion({
        kind: "copy", current: finding.target.before, context: finding.context, draft,
        instruction: "혜택 포기를 강조하지 말고, 현재 수정안과 다른 짧고 중립적인 해지 문구를 한 가지 제안해 줘.",
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (answer.kind === "copy") { setDraft(answer.text); setOriginal(false); }
      setMessage(answer.reason);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "AI 제안을 받지 못했습니다.");
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <>
      <button ref={setAnchor} type="button" className="cancellation-marker nodrag nopan"
        style={{ left: layout.rect.x + layout.rect.width - 13, top: layout.rect.y + layout.rect.height / 2 }}
        {...getReferenceProps({ "aria-label": "감정적 압박 문구 후보", onClick: (event) => pinMarker(event.currentTarget as HTMLButtonElement) })}>
        <CircleAlert size={17} aria-hidden="true" />
      </button>
      {open && <FloatingPortal>
        <FloatingFocusManager context={context} modal={false} disabled={!pinned} initialFocus={-1} returnFocus={false}>
        <section ref={setFloating} className="hover-card cancellation-card"
          data-ready={isPositioned} data-side={placement.split("-")[0]}
          style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}
          {...getFloatingProps({ "aria-label": "감정적 압박 문구 후보", onClick: () => setPinned(true) })}>
          <div className="cancellation-card-content">
          <div className="element-card-heading">
            <strong>혜택 포기를 강조해 해지를 압박할 수 있어요.</strong>
            {pinned && <button type="button" className="icon-button" aria-label="후보 카드 닫기" onClick={(event) => {
              event.stopPropagation();
              close();
              if (domReference.current instanceof HTMLElement) domReference.current.focus();
            }}><X size={16} /></button>}
          </div>
          <div className="cancellation-actions" aria-label={original ? "원본 모달 버튼" : "수정안 모달 버튼"}>
            {layout.actions.map((action, index) => (
              <div className="cancellation-action" key={index}
                style={{ color: action.color, backgroundColor: action.background, borderColor: action.borderColor }}>
                {index === layout.selected ? <>
                  <span data-copy aria-hidden={!original}>{action.text}</span>
                  <span data-copy aria-hidden={original}>{change?.previewText.trim() ?? (resultForPatch ? action.text : "수정안 준비 중…")}</span>
                </> : <span>{action.text}</span>}
              </div>
            ))}
          </div>
          {resultForPatch && !change && <small role="alert">원문 범위를 확인할 수 없습니다. 페이지를 다시 열어 주세요.</small>}
          <div className="cancellation-card-links">
            <button type="button" onClick={() => setOriginal(!original)}>{original ? "수정안 보기" : "원본 보기"}</button>
            <button type="button" className="cancellation-code-toggle" aria-expanded={codeOpen}
              onClick={() => setCodeOpen(!codeOpen)}>{codeOpen ? "코드 접기" : "코드 보기"}</button>
            <div className={`cancellation-code${codeOpen ? " is-open" : ""}`} inert={!codeOpen}><div>
              {change ? <>
                <code>{change.file.path}</code>
                <pre tabIndex={0} aria-label="변경된 HTML 줄"><del>{change.lines.before.split(/\r\n?|\n/).map((line) => "- " + line).join("\n")}</del>
                  <ins>{change.lines.after.split(/\r\n?|\n/).map((line) => "+ " + line).join("\n")}</ins></pre>
              </> : <small>{resultForPatch ? "표시할 변경 줄이 없습니다." : "변경 줄 확인 중…"}</small>}
            </div></div>
          </div>
          {message && <small role="status">{message}</small>}
          {pinned && <div className="cancellation-card-buttons">
            <button type="button" className="import-secondary" disabled={busy || editing} onClick={refine}>{busy ? "요청 중…" : "AI로 다듬기"}</button>
            <button type="button" className="import-primary" disabled={!change || busy || editing || draft.trim() === finding.target.before}
              onClick={() => apply(patch)}>적용</button>
          </div>}
          </div>
        </section>
        </FloatingFocusManager>
      </FloatingPortal>}
    </>
  );
}
