import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { signedInAccountId } from "../../server/auth";
import { database, transaction } from "../../server/db";
import type { CanvasView } from "../import-project";
import type { ScreenId } from "../domain";
import type { ProjectDetails } from "../project-details";
import { teamJson, teamWriteAllowed } from "./team-projects";

export const partBytes = 2 * 1024 * 1024;
export const maxParts = 96;

type View = { lastScreen?: ScreenId; openScreenIds?: ScreenId[]; canvasView?: CanvasView };
export type ProjectSummaryInput = View & {
  name: string; openedAt: number; lastScreen: ScreenId; parentProjectId?: string; details?: ProjectDetails;
};
export class StorageFailure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const notFound = () => new StorageFailure(404, "프로젝트를 찾을 수 없어요.");
const conflict = () => new StorageFailure(409, "다른 기기에 새 작업본이 있어요. 최신 작업본을 다시 열어 주세요.");
export const badInput = () => new StorageFailure(400, "프로젝트 저장 요청을 확인해 주세요.");

let schema: Promise<void> | undefined;
let nextSweep = 0;
async function prepareDatabase() {
  schema ??= transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(45916204)");
    const { rows } = await db.query("SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('lighter_personal_projects') AND attname='details' AND NOT attisdropped) AS ready");
    if (!rows[0].ready) await db.query(await readFile(join(process.cwd(), "lib/server/personal-project-schema.sql"), "utf8"));
  }).catch(error => { schema = undefined; throw error; });
  await schema;
  // Also reclaim abandoned uploads when a later visitor only opens a project list.
  if (Date.now() < nextSweep) return;
  nextSweep = Date.now() + 60_000;
  await database().query(`DELETE FROM lighter_personal_transfers WHERE (user_id,project_id,transfer) IN (
    SELECT user_id,project_id,transfer FROM lighter_personal_transfers WHERE expires_at < now()
    ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED)`);
}

export async function withPersonalAccount(request: Request, action: (account: string) => Promise<Response>) {
  try {
    if (request.method !== "GET" && (!request.headers.get("origin") || !teamWriteAllowed(request))) {
      return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
    }
    const account = await signedInAccountId();
    if (!account) return teamJson({ error: "로그인 후 프로젝트를 열 수 있어요." }, 401);
    if (request.headers.get("X-Lighter-Account") !== account) return teamJson({ error: "로그인 계정이 변경됐어요." }, 403);
    await prepareDatabase();
    return await action(account);
  } catch (error) {
    if (error instanceof StorageFailure) return teamJson({ error: error.message }, error.status);
    return teamJson({ error: "계정 저장소에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
  }
}

function writeProject<T>(owner: string, id: string, run: (db: PoolClient) => Promise<T>) {
  return transaction(async db => {
    // Also serializes competing first commits before a project row exists.
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))", [owner + "/" + id]);
    return run(db);
  });
}

export async function listPersonal(owner: string) {
  const { rows } = await database().query(`SELECT project_id, name, opened_at, parent_id, details, view->>'lastScreen' AS last_screen FROM lighter_personal_projects
    WHERE user_id=$1 ORDER BY opened_at DESC, project_id`, [owner]);
  return rows.map(row => ({
    id: "project:" + row.project_id, name: row.name, lastScreen: row.last_screen,
    openedAt: Number(row.opened_at), ...(row.parent_id ? { parentProjectId: "project:" + row.parent_id } : {}), details: row.details ?? undefined,
  }));
}

export async function personalManifest(owner: string, id: string) {
  const { rows } = await database().query("SELECT revision,transfer,parts,view FROM lighter_personal_projects WHERE user_id=$1 AND project_id=$2", [owner,id]);
  if (!rows.length) throw notFound();
  return rows[0];
}

export async function personalPart(owner: string, id: string, transfer: string, part: number): Promise<Buffer> {
  const { rows } = await database().query(`SELECT b.bytes FROM lighter_personal_parts b
    JOIN lighter_personal_projects p USING(user_id,project_id,transfer)
    WHERE b.user_id=$1 AND b.project_id=$2 AND b.transfer=$3 AND b.part=$4`, [owner,id,transfer,part]);
  if (!rows.length) throw notFound();
  return rows[0].bytes;
}

export function stagePersonalPart(owner: string, id: string, transfer: string, part: number, bytes: Buffer) {
  return writeProject(owner,id,async db => {
    const params = [owner,id,transfer];
    const { rows } = await db.query("SELECT expires_at FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2 AND transfer=$3 FOR UPDATE", params);
    if (rows[0]?.expires_at === null) {
      // A lost PUT response may be retried after the manifest has already been published.
      const existing = await db.query("SELECT 1 FROM lighter_personal_parts WHERE user_id=$1 AND project_id=$2 AND transfer=$3 AND part=$4 AND bytes=$5", [...params,part,bytes]);
      if (!existing.rowCount) throw conflict();
      return;
    }
    if (!rows.length) {
      const pending = await db.query("SELECT count(*)::int AS n FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2 AND expires_at IS NOT NULL", [owner,id]);
      if (pending.rows[0].n >= 4) {
        // A tab may close halfway through an upload. Reuse its slot once it has been
        // quiet for 30s, while allowing overlapping devices to finish their commits.
        const evicted = await db.query(`DELETE FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2 AND transfer=(
          SELECT transfer FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2
          AND expires_at < now() + interval '1 day' - interval '30 seconds' ORDER BY expires_at LIMIT 1)`, [owner,id]);
        if (!evicted.rowCount) throw new StorageFailure(429, "진행 중인 프로젝트 업로드가 많아요. 30초 뒤 다시 시도해 주세요.");
      }
      await db.query("INSERT INTO lighter_personal_transfers(user_id,project_id,transfer,expires_at) VALUES($1,$2,$3, now() + interval '1 day')",params);
    } else {
      await db.query("UPDATE lighter_personal_transfers SET expires_at=now()+interval '1 day' WHERE user_id=$1 AND project_id=$2 AND transfer=$3",params);
    }
    const saved = await db.query(`INSERT INTO lighter_personal_parts(user_id,project_id,transfer,part,bytes) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT (user_id,project_id,transfer,part) DO UPDATE SET part=EXCLUDED.part WHERE lighter_personal_parts.bytes=EXCLUDED.bytes`, [...params,part,bytes]);
    if (!saved.rowCount) throw conflict();
  });
}

export function commitPersonal(owner: string, id: string, transfer: string, parts: number, base: number | null, summary: ProjectSummaryInput) {
  return writeProject(owner,id,async db => {
    const params = [owner,id,transfer];
    const { rows: [current] } = await db.query("SELECT revision,transfer,parts FROM lighter_personal_projects WHERE user_id=$1 AND project_id=$2", [owner,id]);
    if (current?.transfer === transfer && current.parts === parts) return current.revision as number;
    if ((current?.revision ?? null) !== base) {
      await db.query("DELETE FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2 AND transfer=$3 AND expires_at IS NOT NULL",params);
      return null;
    }
    const staged = await db.query(`UPDATE lighter_personal_transfers SET expires_at=NULL WHERE user_id=$1 AND project_id=$2 AND transfer=$3
      AND expires_at IS NOT NULL RETURNING transfer`, params);
    if (!staged.rowCount) throw new StorageFailure(409, "업로드된 파일 조각을 찾을 수 없어요.");
    const { rows:[check] } = await db.query(`SELECT count(*)::int AS count, max(part) AS last FROM lighter_personal_parts
      WHERE user_id=$1 AND project_id=$2 AND transfer=$3`, params);
    if (check.count !== parts || check.last !== parts - 1) throw new StorageFailure(409, "프로젝트 파일 전송이 아직 끝나지 않았어요.");
    const { name, openedAt, parentProjectId, details, ...view } = summary;
    // Changing file content must preserve the latest navigation saved from any device.
    const result = await db.query(`INSERT INTO lighter_personal_projects(user_id,project_id,transfer,parts,revision,name,opened_at,parent_id,view,details)
      VALUES($1,$2,$3,$4,1,$5,$6,$7,$8,$9) ON CONFLICT (user_id,project_id) DO UPDATE SET
      transfer=EXCLUDED.transfer, parts=EXCLUDED.parts, revision=lighter_personal_projects.revision+1, name=EXCLUDED.name,
      opened_at=GREATEST(lighter_personal_projects.opened_at,EXCLUDED.opened_at),parent_id=EXCLUDED.parent_id,
      details=COALESCE(EXCLUDED.details,lighter_personal_projects.details) RETURNING revision`,
      [...params,parts,name,openedAt,parentProjectId?.slice(8) ?? null,view,details ?? null]);
    if (current) await db.query("DELETE FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2 AND transfer=$3", [owner,id,current.transfer]);
    return result.rows[0].revision as number;
  }).then(revision => {
    if (revision === null) throw conflict();
    return revision;
  });
}

export function patchPersonalView(owner: string, id: string, patch: View) {
  return writeProject(owner,id,async db => {
    const { rows } = await db.query("SELECT view FROM lighter_personal_projects WHERE user_id=$1 AND project_id=$2", [owner,id]);
    if (!rows.length) throw notFound();
    const old: View = rows[0].view;
    const view = { ...old, ...patch };
    if (patch.openScreenIds) view.openScreenIds = [...new Set([...(old.openScreenIds ?? []), ...patch.openScreenIds])];
    if (patch.canvasView) {
      view.canvasView = { ...old.canvasView, ...patch.canvasView };
      if (patch.canvasView.framePositions) view.canvasView.framePositions = { ...old.canvasView?.framePositions, ...patch.canvasView.framePositions };
    }
    if ((view.openScreenIds?.length ?? 0) > 1000 || Object.keys(view.canvasView?.framePositions ?? {}).length > 1000) throw badInput();
    await db.query("UPDATE lighter_personal_projects SET view=$3, opened_at=GREATEST(opened_at,$4) WHERE user_id=$1 AND project_id=$2", [owner,id,view,Date.now()]);
  });
}

export function deletePersonal(owner: string, id: string) {
  return writeProject(owner,id,async db => {
    const result = await db.query("DELETE FROM lighter_personal_projects WHERE user_id=$1 AND project_id=$2", [owner,id]);
    if (!result.rowCount) throw notFound();
    await db.query("DELETE FROM lighter_personal_transfers WHERE user_id=$1 AND project_id=$2", [owner,id]);
  });
}
