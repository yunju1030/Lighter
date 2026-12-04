"use client";

import {
  autoUpdate, flip, FloatingPortal, hide, offset, shift, size, useDismiss, useFloating, useInteractions, useRole,
  type VirtualElement,
} from "@floating-ui/react";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { CopyControls } from "./copy-controls";
import type { CopyPatch, CopyTarget } from "../lib/copy-suggestion";
import type { CanvasElementSelection, PreviewRect } from "../lib/preview-selection";

export function ElementCard({ element, path, boundary, onClose, target, comparing, onCompare, edit }: {
  element: CanvasElementSelection;
  path: string;
  boundary: HTMLElement;
  onClose: () => void;
  target: CopyTarget;
  comparing: boolean;
  onCompare: (patch: CopyPatch | null) => void;
  edit: Parameters<typeof CopyControls>[0]["edit"];
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  const geometry = useRef<PreviewRect | null>(null);
  const { frame, rect } = element;
  const reference = useMemo<VirtualElement>(() => ({
    contextElement: frame,
    getBoundingClientRect() {
      const box = frame.getBoundingClientRect();
      const local = geometry.current;
      if (!local || !frame.clientWidth || !frame.clientHeight) return new DOMRect(box.left, box.top);
      const scaleX = box.width / frame.clientWidth;
      const scaleY = box.height / frame.clientHeight;
      return new DOMRect(box.left + local.x * scaleX, box.top + local.y * scaleY,
        local.width * scaleX, local.height * scaleY);
    },
  }), [frame]);
  const { refs, floatingStyles, context, isPositioned, middlewareData, update } = useFloating({
    open: true,
    onOpenChange(open, _event, reason) {
      if (open) return;
      if (reason === "escape-key") element.restoreFocus();
      onClose();
    },
    placement: "right-start",
    strategy: "fixed",
    whileElementsMounted(reference, floating, update) {
      return autoUpdate(reference, floating, update, { animationFrame: true });
    },
    middleware: [
      offset(10), flip({ boundary, padding: 8, fallbackPlacements: ["left-start", "top", "bottom"] }),
      shift({ boundary, padding: 8 }),
      size({ boundary, padding: 8, apply({ availableWidth, availableHeight, elements }) {
        Object.assign(elements.floating.style, {
          maxWidth: `${Math.max(0, Math.min(310, availableWidth))}px`,
          maxHeight: `${Math.max(0, availableHeight)}px`,
        });
      } }),
      hide({ boundary }),
    ],
  });
  const { setFloating, setPositionReference } = refs;

  useEffect(() => {
    setPositionReference(reference);
  }, [reference, setPositionReference]);
  const dismiss = useDismiss(context, {
    outsidePressEvent: "click",
    outsidePress: (event) => !(event.target instanceof Element &&
      event.target.closest(".canvas-tools, .frame-drag, .react-flow__minimap, .working-actions")),
  });
  const role = useRole(context, { role: "dialog" });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  useEffect(() => {
    geometry.current = rect;
    void update();
  }, [rect, update]);

  const visible = !!rect && isPositioned && !middlewareData.hide?.referenceHidden;
  useEffect(() => {
    if (!visible || !element.keyboard || focused.current) return;
    focused.current = true;
    closeButton.current?.focus({ preventScroll: true });
  }, [visible, element.keyboard]);

  return (
    <FloatingPortal>
      <div ref={setFloating} className="hover-card element-card" {...getFloatingProps({
        "aria-label": "선택한 요소",
        style: { ...floatingStyles, visibility: visible ? "visible" : "hidden" },
        "aria-hidden": !visible,
      })}>
        <div className="element-card-heading">
          <strong>현재 문구</strong>
          <button ref={closeButton} type="button" className="icon-button" aria-label="요소 카드 닫기"
            onClick={() => { element.restoreFocus(); onClose(); }}><X size={15} /></button>
        </div>
        <p>{element.text}</p>
        <small>{element.source
          ? <code title={path}>{path}:{element.source.line}:{element.source.column}</code>
          : "소스 위치 미확인"}</small>
        <CopyControls target={target} context={element.context} comparing={comparing} onCompare={onCompare} edit={edit} />
      </div>
    </FloatingPortal>
  );
}
