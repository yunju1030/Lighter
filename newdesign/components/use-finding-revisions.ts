"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PersonalFinding } from "../lib/personal-inspection";
import type { SavedProject } from "../lib/import-project";
import type { ReviewRevision } from "../lib/review-revision";
import type { FindingRevisionControls, FindingRevisionView } from "./finding-revision-popover";

type Draft = { source: string; id: string; view: FindingRevisionView };

export function useFindingRevisions(record: SavedProject, version: string | undefined,
  save: (revision: ReviewRevision, version?: string) => Promise<void>): FindingRevisionControls {
  const source = useMemo(() => JSON.stringify([record.project.id, version ?? record.project.files.map((f) => f.workingVersionId)]),
    [record.project.id, record.project.files, version]);
  const [draft, setDraft] = useState<Draft>();
  const pending = useRef<{ key: string; abort: AbortController } | null>(null);
  useEffect(() => () => { pending.current?.abort.abort(); pending.current = null; }, [source]);

  function get(item: PersonalFinding) {
    return draft?.source === source && draft.id === item.id ? draft.view : undefined;
  }
  async function prepare(item: PersonalFinding) {
    const key = JSON.stringify([source, item.id]);
    if (pending.current?.key === key) return;
    const cached = get(item);
    if (cached && cached.status !== "error" && cached.status !== "loading") return;
    pending.current?.abort.abort();
    const abort = new AbortController();
    pending.current = { key, abort };
    const set = (view: FindingRevisionView) => { if (!abort.signal.aborted) setDraft({ source, id: item.id, view }); };
    set({ status: "loading" });
    try {
      const { proposeFindingRevision } = await import("../lib/finding-revision");
      const result = await proposeFindingRevision(record, item, abort.signal);
      if (abort.signal.aborted) return;
      if (result.kind === "insufficient" || !item.file) {
        set({ status: "unavailable", message: result.kind === "insufficient" ? result.reason : "수정할 파일 위치를 확인할 수 없습니다." });
        return;
      }
      const { compareReviewRevision } = await import("../lib/review-comparison");
      const comparison = await compareReviewRevision(record, result.revision, item.file, result.regionLine);
      set({ status: "ready", comparison });
    } catch (error) {
      set({ status: "error", message: error instanceof Error && /[가-힣]/.test(error.message) ? error.message : "수정안을 준비하지 못했습니다. 다시 시도해 주세요." });
    } finally {
      if (pending.current?.abort === abort) pending.current = null;
    }
  }
  async function apply(item: PersonalFinding) {
    const view = get(item);
    if (view?.status !== "ready") return;
    const update = (next: FindingRevisionView) => setDraft((current) =>
      current?.source === source && current.id === item.id ? { ...current, view: next } : current);
    update({ status: "applying", comparison: view.comparison });
    try {
      await save(view.comparison.revision, version);
      update({ status: "applied", message: "프로젝트 작업본에 저장했습니다." });
    } catch (error) {
      update({ status: "error", message: error instanceof Error ? error.message : "작업본에 저장하지 못했습니다." });
    }
  }
  return { get, prepare, apply };
}
