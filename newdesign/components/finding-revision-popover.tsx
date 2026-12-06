"use client";

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, hide, offset, safePolygon, shift,
  size, useDismiss, useFloating, useFocus, useHover, useInteractions, useRole,
} from "@floating-ui/react";
import { Check, ChevronRight, Code2, FileCode2, LoaderCircle, X } from "lucide-react";
import { createContext, useContext, useEffect, useId, useState, type ButtonHTMLAttributes,
  type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { PersonalFinding } from "../lib/personal-inspection";
import type { ReviewComparison } from "./review-revision-preview";
import styles from "./finding-revision-popover.module.css";

export type FindingRevisionView = { status: "loading" }
  | { status: "ready" | "applying"; comparison: ReviewComparison }
  | { status: "unavailable" | "error" | "applied"; message: string };
export type FindingRevisionControls = {
  get(item: PersonalFinding): FindingRevisionView | undefined;
  prepare(item: PersonalFinding): void;
  apply(item: PersonalFinding): void;
  applyBlock?: string;
  acquire?: () => void;
};

type OpenCard = { id: string; pinned: boolean } | null;
const CardGroup = createContext<{ active: OpenCard; setActive: Dispatch<SetStateAction<OpenCard>> } | null>(null);

export function FindingCardGroup({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<OpenCard>(null);
  return <CardGroup.Provider value={{ active, setActive }}>{children}</CardGroup.Provider>;
}

function Comparison({ comparison }: { comparison: ReviewComparison }) {
  const [after, setAfter] = useState(true);
  return <>
    <div className={styles.comparisonHead}>
      <h4>화면 비교</h4>
      <div className={styles.toggle} role="group" aria-label="화면 비교">
        <button type="button" aria-pressed={!after} onClick={() => setAfter(false)}>수정 전</button>
        <button type="button" aria-pressed={after} onClick={() => setAfter(true)}>수정 후</button>
      </div>
    </div>
    <iframe className={styles.preview} title={after ? "수정 후 화면 조각" : "수정 전 화면 조각"}
      sandbox="" referrerPolicy="no-referrer" tabIndex={-1} srcDoc={after ? comparison.after : comparison.before} />
    <details className={styles.code}>
      <summary><Code2 size={15} aria-hidden="true" />코드 변경 보기<ChevronRight size={14} aria-hidden="true" /></summary>
      {comparison.revision.edits.map((edit) => <div key={`${edit.fileId}:${edit.startLine}`}>
        <p className={styles.filename}><FileCode2 size={13} aria-hidden="true" />{edit.path} · {edit.startLine}행</p>
        <pre className={styles.before} aria-label="수정 전 코드">{edit.before.split("\n").map((line) => `− ${line}`).join("\n")}</pre>
        {edit.after && <pre className={styles.after} aria-label="수정 후 코드">{edit.after.split("\n").map((line) => `+ ${line}`).join("\n")}</pre>}
      </div>)}
    </details>
  </>;
}

function FindingCardBody({ item, controls, close }: {
  item: PersonalFinding; controls: FindingRevisionControls; close: () => void;
}) {
  const state = controls.get(item);
  const comparison = state && "comparison" in state ? state.comparison : undefined;
  const busy = !state || state.status === "loading";
  return <>
    <header className={styles.header}>
      <div><span className={styles.severity} data-severity={item.severity}>
        <span aria-hidden="true">{item.severity === "red" ? "!" : "?"}</span>{item.severity === "red" ? "경고" : "주의"}
      </span><h3>{item.title}</h3></div>
      <button type="button" className={styles.close} aria-label="수정안 닫기" onClick={close}><X size={16} aria-hidden="true" /></button>
    </header>
    <div className={styles.content}>
      <p className={styles.fact}>{item.fact}</p>
      {!comparison && state?.status !== "applied" && item.check && <>
        <h4 className={styles.sectionTitle}>이렇게 살펴보세요</h4><p>{item.check}</p>
      </>}
      {comparison && <>
        <h4 className={styles.sectionTitle}>수정안</h4><p>{comparison.revision.reason}</p>
        <Comparison key={comparison.revision.id} comparison={comparison} />
      </>}
      {busy && <p className={styles.status} role="status"><LoaderCircle size={15} aria-hidden="true" />현재 코드에서 수정안을 준비하고 있어요.</p>}
      {state && "message" in state && <p className={styles.status} role="status" data-status={state.status}>
        {state.status === "applied" && <Check size={16} aria-hidden="true" />}{state.message}</p>}
    </div>
    {(comparison || state?.status === "error") && <footer className={styles.actions}>
      {comparison && <>
        {controls.applyBlock && <p role="status">{controls.applyBlock}</p>}
        {controls.applyBlock && controls.acquire && <button className={styles.secondary} type="button" onClick={controls.acquire}>편집 시작</button>}
        <button type="button" className={styles.primary} disabled={!!controls.applyBlock || state?.status !== "ready"}
          onClick={() => controls.apply(item)}>{state?.status === "applying" ? "적용 중…" : "수정 적용"}</button>
      </>}
      {state?.status === "error" && <button type="button" className={styles.secondary} onClick={() => controls.prepare(item)}>다시 시도</button>}
    </footer>}
  </>;
}

type TriggerProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  item: PersonalFinding; controls: FindingRevisionControls; select: () => void;
};

export function FindingRevisionTrigger({ item, controls, select, children, ...buttonProps }: TriggerProps) {
  const group = useContext(CardGroup)!;
  const id = useId();
  const open = group.active?.id === id;
  const pinned = open && group.active?.pinned === true;
  const { setActive } = group;
  useEffect(() => () => setActive((active) => active?.id === id ? null : active), [id, setActive]);
  useEffect(() => {
    if (open && !controls.get(item)) controls.prepare(item);
  }, [open, controls, item]);
  function show(pin: boolean) {
    if (!pin && group.active?.pinned && !open) return;
    setActive({ id, pinned: pin || pinned });
  }
  function close() { setActive((active) => active?.id === id ? null : active); }
  const { refs: { setReference, setFloating }, context, floatingStyles, middlewareData, isPositioned } = useFloating({ open,
    onOpenChange(next, _, reason) {
      if (next) show(false);
      else if (!pinned || reason !== "focus") close();
    },
    placement: "right-start", strategy: "fixed", middleware: [offset(10), flip({ padding: 12 }), shift({ padding: 12 }),
      size({ padding: 12, apply({ availableHeight, elements }) {
        elements.floating.style.setProperty("--available-height", `${availableHeight}px`);
      } }), hide()],
    whileElementsMounted: (reference, element, update) => autoUpdate(reference, element, update, { animationFrame: true }),
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { enabled: !pinned, mouseOnly: true, delay: { open: 180, close: 140 }, handleClose: safePolygon({ buffer: 8 }) }),
    useFocus(context), useDismiss(context), useRole(context, { role: "dialog" }),
  ]);
  return <>
    <button type="button" ref={setReference} {...getReferenceProps({ ...buttonProps,
      onClick(event) { event.stopPropagation(); show(true); select(); },
    })}>{children}</button>
    {open && <FloatingPortal><FloatingFocusManager context={context} modal={false} initialFocus={-1}>
      <section ref={setFloating} className={styles.card} aria-label={`${item.title} 수정안`}
        style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}
        {...getFloatingProps({ onPointerDown(event) { event.stopPropagation(); }, onClick(event) { event.stopPropagation(); } })}>
        <FindingCardBody item={item} controls={controls} close={() => context.onOpenChange(false, undefined, "escape-key")} />
      </section>
    </FloatingFocusManager></FloatingPortal>}
  </>;
}
