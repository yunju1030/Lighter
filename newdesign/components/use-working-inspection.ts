"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type { SavedProject } from "../lib/import-project";
import { changedInspectionSource, workingInspectionSnapshot } from "../lib/working-inspection";
import { updateProjectRecord } from "../lib/project-storage";
import type { TeamInspection } from "../lib/team-project";

export function useWorkingInspection(record: SavedProject, enabled: boolean,
  onSaved: (source: string, review: NonNullable<SavedProject["personalImportReview"]>) => void, account?: string): TeamInspection | undefined {
  const source = useMemo(() => enabled ? changedInspectionSource(record.project) : "", [enabled, record.project]);
  const cached = source && record.workingImportReview?.source === source ? record.workingImportReview.review : undefined;
  const [failed, setFailed] = useState<{ key: string; message: string }>();
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([record.project.id, source, attempt]);
  const snapshot = useEffectEvent(() => record);
  const accept = useEffectEvent(onSaved);
  useEffect(() => {
    if (!source || cached) return;
    let current = true;
    async function inspect() {
      const { inspectPersonalImport } = await import("../lib/personal-import-review");
      if (!current) return;
      const working = await workingInspectionSnapshot(snapshot());
      if (!current) return;
      const review = await inspectPersonalImport(working, { completed: new Map(), limitations: new Map() });
      if (!current) return;
      await updateProjectRecord(working.project.id, (latest) => changedInspectionSource(latest.project) === source
        ? { ...latest, workingImportReview: { source, review } } : latest, account);
      if (current) accept(source, review);
    }
    void inspect().catch((error: unknown) => {
      if (current) setFailed({ key, message: error instanceof Error ? error.message : "수정한 작업본을 검사하지 못했습니다." });
    });
    return () => { current = false; };
  }, [account, cached, key, source]);
  if (!source) return undefined;
  return { state: cached ? "done" : failed?.key === key ? "failed" : "running",
    review: cached, error: failed?.key === key ? failed.message : undefined, retry: () => retry((n) => n + 1) };
}
