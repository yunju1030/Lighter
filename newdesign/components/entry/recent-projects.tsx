"use client";

import Link from "next/link";
import { FolderOpen, MoreHorizontal, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ProjectId } from "../../lib/domain";
import { deleteProject, type recentProjects } from "../../lib/project-storage";
import styles from "./entry-journey.module.css";

export function RecentProjects({ items, onDelete }: {
  items: Awaited<ReturnType<typeof recentProjects>>;
  onDelete: (id: ProjectId) => void;
}) {
  const [open, setOpen] = useState<ProjectId | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activeRow = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!open || busy) return;
    function pointer(event: PointerEvent) {
      if (!activeRow.current?.contains(event.target as Node)) setOpen(null);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        activeRow.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
        setOpen(null);
      }
    }
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [open, busy]);

  async function remove(id: ProjectId) {
    if (busy) return;
    if (!confirm) { setConfirm(true); return; }
    setBusy(true);
    try {
      await deleteProject(id);
      setOpen(null);
      onDelete(id);
    } catch {
      setError("프로젝트를 삭제하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return <ul className={styles.recents}>{items.map(({ id, name, openedAt }) => {
    const path = "/projects/" + id.slice(8);
    const expanded = id === open;
    return <li key={id} ref={expanded ? activeRow : undefined}
      onBlur={(event) => {
        if (expanded && !busy && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(null);
      }}>
      <Link href={path}><FolderOpen size={17} aria-hidden="true" /> <span>{name}</span></Link>
      <time dateTime={new Date(openedAt).toISOString()}>{new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(openedAt)}</time>
      <button className={styles.more} type="button" aria-label={name + " 프로젝트 메뉴"}
        aria-expanded={expanded} aria-controls={expanded ? "recent-project-actions" : undefined} disabled={busy}
        onClick={() => { setOpen(expanded ? null : id); setError(""); setConfirm(false); }}>
        <MoreHorizontal size={19} aria-hidden="true" />
      </button>
      {expanded && <div className={styles.recentMenu} id="recent-project-actions">
        {confirm ? <button type="button" disabled={busy} onClick={() => setConfirm(false)}>취소</button> :
          <Link href={path}><FolderOpen size={15} aria-hidden="true" />프로젝트 열기</Link>}
        <button className={styles.delete} type="button" disabled={busy} onClick={() => void remove(id)}>
          <Trash2 size={15} aria-hidden="true" />{busy ? "삭제 중…" : confirm ? "삭제 확인" : "삭제"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>}
    </li>;
  })}</ul>;
}
