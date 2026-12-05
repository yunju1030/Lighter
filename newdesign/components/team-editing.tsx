"use client";

import { Check, Pencil, Undo2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { HistoryId } from "../lib/domain";
import type { SavedProject } from "../lib/import-project";
import type { ReviewRevision } from "../lib/review-revision";
import type { TeamEditCommand, TeamEditingState, TeamWorktree } from "../lib/team-editing";
import { useTeamComments } from "./team-comments";

export type TeamEditing = {
  record: SavedProject;
  version: string;
  canEdit: boolean;
  ownsLock: boolean;
  editorName?: string;
  ready: boolean;
  busy: boolean;
  status: string;
  acquire: () => void;
  release: () => void;
  apply: (revision: ReviewRevision, version: string) => Promise<void>;
  undo: (historyId: HistoryId) => Promise<void>;
};

function decodeFile(base64: string) {
  return new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]);
}

export function useSharedTeamEditing(id: string, original: SavedProject): TeamEditing {
  const comments = useTeamComments();
  const state = comments?.editing;
  const endpoint = "/api/teams/" + encodeURIComponent(id) + "/editing";
  const token = useRef<string | null>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const [worktree, setWorktree] = useState<{ version: string; record: SavedProject } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const current = worktree?.version ?? "-1";
  const connected = comments?.connection !== "denied";
  const ownsLock = connected && !!claim && state?.lock?.claimId === claim;
  const ready = !!worktree && connected && (state?.workVersion === undefined || BigInt(current) >= BigInt(state.workVersion));

  function accept(tree: TeamWorktree) {
    const blobs = { ...original.blobs };
    for (const [ref, file] of Object.entries(tree.files)) blobs[ref] = decodeFile(file);
    if (tree.project.files.some((file) => {
      const version = tree.project.versions.find(({ id }) => id === file.workingVersionId);
      return !version || !blobs[version.bytesRef];
    })) throw new Error("공유 작업본 파일을 모두 받지 못했습니다.");
    setWorktree((previous) => !previous || BigInt(tree.version) > BigInt(previous.version)
      ? { version: tree.version, record: { ...original, project: tree.project, blobs } } : previous);
  }

  const receive = useEffectEvent(accept);
  const target = state?.workVersion ?? "-1";
  const needsSnapshot = !worktree || BigInt(target) > BigInt(current);
  useEffect(() => {
    if (!needsSnapshot || !connected) return;
    const controller = new AbortController();
    // Each request fetches the complete current manifest and only the changed file bytes.
    // A late response cannot replace a newer client snapshot.
    let retry: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        const result = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
        if (!result.ok) throw new Error("공유 작업본을 불러오지 못했습니다.");
        const tree = await result.json() as TeamWorktree;
        if (BigInt(tree.version) < BigInt(target)) throw new Error("공유 작업본이 갱신되는 중입니다.");
        if (!controller.signal.aborted) receive(tree);
      } catch {
        if (!controller.signal.aborted) retry = setTimeout(refresh, 1600);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(retry); };
  }, [connected, endpoint, needsSnapshot, target]);

  async function send(command: TeamEditCommand) {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      signal: AbortSignal.timeout(25_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "팀 편집 요청에 실패했습니다.");
    return result;
  }

  const renew = useEffectEvent(async () => {
    const key = token.current;
    if (!key || !claim) return;
    try {
      const result: TeamEditingState = await send({ kind: "renew", token: key, claimId: claim });
      if (token.current === key) comments?.acceptEditing(result);
    } catch {
      // The realtime state or an explicit server rejection determines ownership.
      // A transient heartbeat failure alone doesn't invalidate a still-active lease.
    }
  });
  useEffect(() => {
    if (!ownsLock) return;
    const timer = setInterval(() => void renew(), 8000);
    return () => clearInterval(timer);
  }, [ownsLock]);

  async function toggle(kind: "acquire" | "release") {
    if (busy) return;
    setBusy(true);
    setStatus("");
    if (kind === "acquire" && !token.current) token.current = crypto.randomUUID();
    const key = token.current;
    try {
      if (!key) return;
      if (kind === "release" && !claim) return;
      const result: TeamEditingState = kind === "acquire"
        ? await send({ kind, token: key }) : await send({ kind, token: key, claimId: claim! });
      if (kind === "release") token.current = null;
      setClaim(result.lock?.claimId ?? null);
      comments?.acceptEditing(result);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "편집권을 확인할 수 없습니다.");
    } finally { setBusy(false); }
  }

  async function persist(command: TeamEditCommand) {
    if (!ownsLock || !ready) throw new Error("유효한 편집권과 최신 작업본이 필요합니다.");
    const { version } = await send(command) as { version: string };
    if (state) comments?.acceptEditing({ ...state, workVersion: version });
  }

  return {
    record: worktree?.record ?? original, version: current, editorName: state?.lock?.displayName,
    canEdit: ownsLock && ready, ownsLock, ready, busy, status,
    acquire: () => void toggle("acquire"), release: () => void toggle("release"),
    apply: (revision, version) => persist({ kind: "apply", token: token.current ?? "", claimId: claim ?? "", revision, version }),
    undo: (historyId) => persist({ kind: "undo", token: token.current ?? "", claimId: claim ?? "", historyId, version: current }),
  };
}

export function TeamEditingControls({ editing, undo, undoDisabled }: { editing: TeamEditing; undo: () => void; undoDisabled: boolean }) {
  const note = !editing.ready ? "공유 작업본 동기화 중" : editing.editorName && !editing.ownsLock ? editing.editorName + "님이 편집 중" : undefined;
  return <div className="team-editing-controls">
    {editing.ownsLock ? <button type="button" className="studio-tool studio-edit" data-owned aria-label="편집 종료"
      disabled={editing.busy} onClick={editing.release} title="편집 종료"><Check size={15} aria-hidden="true" /><span>편집 종료</span></button>
      : <button type="button" className="studio-tool studio-edit" disabled={editing.busy || !!editing.editorName || !editing.ready}
        onClick={editing.acquire} title={note || "편집 시작"} aria-label="편집 시작"><Pencil size={14} aria-hidden="true" /><span>편집 시작</span></button>}
    <button type="button" className="studio-tool" disabled={undoDisabled || !editing.canEdit} title="되돌리기" aria-label="되돌리기" onClick={undo}><Undo2 size={15} aria-hidden="true" /></button>
  </div>;
}
