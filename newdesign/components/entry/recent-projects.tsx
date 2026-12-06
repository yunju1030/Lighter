"use client";

import Link from "next/link";
import { FolderOpen, MoreHorizontal, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ProjectId } from "../../lib/domain";
import { deleteProject, readProjectRecord, recentProjects, saveProject, type ProjectSummary } from "../../lib/project-storage";
import styles from "./entry-journey.module.css";

export function RecentProjects({ items, account, onDelete }: {
  account?: string;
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
      await deleteProject(id, account);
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

export function GuestProjectImport({ account, saved, onImport }: {
  account: string; saved: ProjectSummary[]; onImport: () => void;
}) {
  const [device, setDevice] = useState<ProjectSummary[]>([]);
  const [busy, setBusy] = useState<ProjectId>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void recentProjects().then((items) => { if (active) setDevice(items); }, () => {});
    return () => { active = false; };
  }, []);

  const available = device.filter((item) => !saved.some(({ id }) => id === item.id));
  if (!available.length) return null;

  async function copy(item: ProjectSummary) {
    setBusy(item.id);
    setError("");
    try {
      const project = await readProjectRecord(item.id);
      if (!project) throw new Error("이 브라우저에서 프로젝트를 찾을 수 없어요.");
      await saveProject(project, account);
      onImport();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "계정에 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setBusy(undefined); }
  }

  return <details className={styles.deviceImports}>
    <summary>이 브라우저의 게스트 프로젝트 가져오기</summary>
    <ul>{available.map((item) => <li key={item.id}>
      <span>{item.name}</span>
      <button type="button" disabled={!!busy} onClick={() => void copy(item)}>
        {busy === item.id ? "저장 중…" : "계정에 저장"}
      </button>
    </li>)}</ul>
    {error && <p role="alert">{error}</p>}
  </details>;
}
