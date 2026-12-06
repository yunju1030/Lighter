"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { personalCriteriaVersion } from "../lib/personal-criteria";
import type { SavedProject } from "../lib/import-project";
import { changedInspectionSource, workingInspectionSnapshot } from "../lib/working-inspection";
import { updateProjectRecord } from "../lib/project-storage";
import type { TeamInspection } from "../lib/team-project";

export function useWorkingInspection(record: SavedProject, source: string | undefined,
  onSaved: (source: string, review: NonNullable<SavedProject["personalImportReview"]>) => void, account?: string): TeamInspection | undefined {
  const report = source
    ? (record.workingImportReview?.source === source ? record.workingImportReview.review : undefined)
    : record.personalImportReview;
  const inspectHere = source !== undefined && (!!source || !!report);
  const cached = report?.criterionVersion === personalCriteriaVersion ? report : undefined;
  const [failed, setFailed] = useState<{ key: string; message: string }>();
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([record.project.id, source, attempt]);
  const snapshot = useEffectEvent(() => record);
  const accept = useEffectEvent(onSaved);
  useEffect(() => {
    if (!inspectHere || source === undefined || cached) return;
    let current = true;
    async function inspect() {
      const { inspectPersonalImport } = await import("../lib/personal-import-review");
      if (!current) return;
      const working = source ? await workingInspectionSnapshot(snapshot()) : snapshot();
      if (!current) return;
      const review = await inspectPersonalImport(working, { completed: new Map(), limitations: new Map() });
      if (!current) return;
      await updateProjectRecord(working.project.id, (latest) => {
        if (changedInspectionSource(latest.project) !== source) return latest;
        return source ? { ...latest, workingImportReview: { source, review } } : { ...latest, personalImportReview: review };
      }, account);
      if (current) accept(source ?? "", review);
    }
    void inspect().catch((error: unknown) => {
      if (current) setFailed({ key, message: error instanceof Error ? error.message : "프로젝트를 검사하지 못했습니다." });
    });
    return () => { current = false; };
  }, [account, cached, inspectHere, key, source]);
  if (!inspectHere) return undefined;
  return { state: cached ? "done" : failed?.key === key ? "failed" : "running",
    review: cached, error: failed?.key === key ? failed.message : undefined, retry: () => retry((n) => n + 1) };
}
