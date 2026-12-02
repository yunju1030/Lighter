import { transaction } from "./db";
import { removeProjectObjects } from "./objects";
import { member, Problem } from "./project-access";
import type { PoolClient } from "pg";

async function unreferencedObjects(db: PoolClient, keys: string[]) {
  if (!keys.length) return [];
  const result = await db.query<{key:string}>(`
    SELECT key FROM unnest($1::text[]) AS candidate(key)
    WHERE NOT EXISTS (SELECT 1 FROM lighter_versions WHERE object_key=candidate.key)
      AND NOT EXISTS (SELECT 1 FROM lighter_image_scans WHERE object_key=candidate.key)`,[keys]);
  return result.rows.map(row=>row.key);
}

export async function deleteInspection(project: string, user: string, target: string, kind: "image" | "website") {
  const keys = await transaction(async (db) => {
    await member(db,project,user,"edit");
    const table = kind==="image" ? "lighter_image_scans" : "lighter_files";
    const {rows:[item]} = await db.query(
      `SELECT ${kind==="image"?"object_key, status='running' AND updated>=now()-interval '3 minutes' AS running":"id"} FROM ${table} WHERE project_id=$1 AND id=$2 FOR UPDATE`,[project,target]);
    if (!item) throw new Problem("검사 결과를 찾을 수 없어요.",404);
    if (item.running) throw new Problem("분석이 끝난 뒤 이 검사를 삭제해 주세요.",409);
    const {rows:[tables]} = await db.query("SELECT to_regclass('lighter_figma_comment_attempts') AS comments, to_regclass('lighter_design_versions') AS designs");
    if (tables.designs) {
      await db.query("DELETE FROM lighter_design_versions WHERE project_id=$1 AND target=$2 AND kind=ANY($3::text[])",
        [project,target,kind==="image"?["figma","image"]:["html"]]);
    }
    let objects: string[];
    if (kind==="image") {
      if (tables.comments) await db.query("DELETE FROM lighter_figma_comment_attempts WHERE scan_id=$1",[target]);
      objects = item.object_key ? [item.object_key] : [];
    } else {
      await db.query("DELETE FROM lighter_messages WHERE file_id=$1",[target]);
      await db.query("DELETE FROM lighter_inspections WHERE file_id=$1",[target]);
      await db.query("DELETE FROM lighter_changes WHERE file_id=$1",[target]);
      const {rows} = await db.query<{object_key:string}>("DELETE FROM lighter_versions WHERE file_id=$1 RETURNING object_key",[target]);
      objects = rows.map(row=>row.object_key);
    }
    await db.query(`DELETE FROM ${table} WHERE project_id=$1 AND id=$2`,[project,target]);
    return unreferencedObjects(db,[...new Set(objects)]);
  });
  return { pendingFiles:await removeProjectObjects(keys) };
}

export async function deleteProject(project: string, user: string) {
  const keys = await transaction(async (db) => {
    const locked = await db.query("SELECT id FROM lighter_projects WHERE id=$1 FOR UPDATE",[project]);
    if (!locked.rowCount) throw new Problem("프로젝트를 찾을 수 없어요.",404);
    await member(db,project,user,"owner");
    const files = "SELECT id FROM lighter_files WHERE project_id=$1";
    const scans = "SELECT id FROM lighter_image_scans WHERE project_id=$1";
    const {rows} = await db.query<{object_key:string}>(`
      SELECT object_key FROM lighter_versions WHERE file_id IN (${files})
      UNION SELECT object_key FROM lighter_image_scans WHERE project_id=$1 AND object_key IS NOT NULL`,[project]);
    await db.query(`DELETE FROM lighter_messages WHERE project_id=$1 OR file_id IN (${files})`,[project]);
    await db.query("DELETE FROM lighter_invites WHERE project_id=$1",[project]);
    const {rows:[tables]} = await db.query("SELECT to_regclass('lighter_figma_comment_attempts') AS comments, to_regclass('lighter_figma_oauth') AS oauth, to_regclass('lighter_design_versions') AS designs");
    if (tables.comments) await db.query(`DELETE FROM lighter_figma_comment_attempts WHERE scan_id IN (${scans})`,[project]);
    if (tables.oauth) await db.query("DELETE FROM lighter_figma_oauth WHERE project_id=$1",[project]);
    if (tables.designs) await db.query("DELETE FROM lighter_design_versions WHERE project_id=$1",[project]);
    for (const table of ["lighter_inspections","lighter_changes","lighter_versions"]) {
      await db.query(`DELETE FROM ${table} WHERE file_id IN (${files})`,[project]);
    }
    await db.query("DELETE FROM lighter_files WHERE project_id=$1",[project]);
    await db.query("DELETE FROM lighter_image_scans WHERE project_id=$1",[project]);
    await db.query("DELETE FROM lighter_members WHERE project_id=$1",[project]);
    await db.query("DELETE FROM lighter_projects WHERE id=$1",[project]);
    return unreferencedObjects(db,rows.map(row=>row.object_key));
  });
  return { pendingFiles:await removeProjectObjects(keys) };
}
