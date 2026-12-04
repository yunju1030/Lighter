import "server-only";
import { hasControl } from "../import-project";
import { neonDatabase } from "./neon";
import type { ReviewHistoryEvent } from "../review-history";
import { array, object, text } from "./inspection-request";

export function readHistoryEvent(value: unknown): ReviewHistoryEvent | null {
  if (!object(value) || !text(value.operationId, 45) || !/^history:[\da-f-]{36}$/i.test(value.operationId) ||
      !text(value.projectId, 100) || !/^project:[\da-f-]{36}$/i.test(value.projectId) ||
      !text(value.itemId, 100) || !/^review:[\da-f]{64}$/.test(value.itemId) ||
      (value.kind !== "apply" && value.kind !== "undo") ||
      !text(value.at, 24) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.at) || !Number.isFinite(Date.parse(value.at)) ||
      !array(value.files, 8) || !value.files.length) return null;
  const files: ReviewHistoryEvent["files"] = [];
  for (const file of value.files) {
    if (!object(file) || !text(file.path, 1024) || !/\.(?:html?|m?js|cjs)$/i.test(file.path) ||
        (/[\\:]/.test(file.path) || hasControl(file.path)) || file.path.split("/").some((part) => !part || part.startsWith(".")) ||
        !text(file.from, 100) || !/^version:[\w:-]+$/.test(file.from) ||
        !text(file.to, 100) || !/^version:[\w:-]+$/.test(file.to) ||
        file.from === file.to || files.some(({ path }) => path === file.path)) return null;
    files.push({ path: file.path, from: file.from as ReviewHistoryEvent["files"][number]["from"],
      to: file.to as ReviewHistoryEvent["files"][number]["to"] });
  }
  return { operationId: value.operationId as ReviewHistoryEvent["operationId"], projectId: value.projectId as ReviewHistoryEvent["projectId"],
    itemId: value.itemId, kind: value.kind, at: value.at, files };
}

export async function insertReviewHistory(event: ReviewHistoryEvent, databaseUrl: string, signal: AbortSignal) {
  const sql = neonDatabase(databaseUrl, signal);
  const summary = event.kind === "apply" ? "검토 수정안을 작업본에 적용" : "검토 수정안 적용을 되돌림";
  await sql`INSERT INTO lighter_review_history (operation_id, project_id, review_item_id, kind, files, summary, occurred_at)
    VALUES (${event.operationId}, ${event.projectId}, ${event.itemId}, ${event.kind}, ${JSON.stringify(event.files)}::jsonb, ${summary}, ${event.at}::timestamptz)
    ON CONFLICT (operation_id) DO NOTHING`;
}
