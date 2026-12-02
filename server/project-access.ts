import type { PoolClient } from "pg";

export class Problem extends Error {
  readonly status: number;
  retryAt?: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function id(value: unknown) {
  if (typeof value !== "string" || !uuid.test(value)) throw new Problem("올바른 항목을 선택해 주세요.");
  return value;
}
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export async function member(db: PoolClient, project: string, userId: string, need: "read" | "edit" | "owner" = "read") {
  const { rows: [row] } = await db.query("SELECT m.role,p.type FROM lighter_members m JOIN lighter_projects p ON p.id=m.project_id WHERE m.project_id=$1 AND m.user_id=$2 FOR SHARE OF m", [project, userId]);
  if (!row) throw new Problem("프로젝트를 찾을 수 없어요.", 404);
  if (need === "owner" && row.role !== "owner" || need === "edit" && row.role === "viewer") throw new Problem("이 작업을 할 권한이 없어요.", 403);
  return row;
}

