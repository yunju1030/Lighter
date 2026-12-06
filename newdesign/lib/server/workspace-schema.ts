import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { transaction } from "../../server/db";

let ready: Promise<void> | undefined;

export function ensureWorkspaceSchema() {
  ready ??= transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(45916203)");
    const { rows: [state] } = await db.query<{ ready: boolean }>(`
      SELECT to_regclass('lighter_team_members') IS NOT NULL
        AND to_regclass('lighter_team_layouts') IS NOT NULL
        AND to_regclass('lighter_team_version_blobs') IS NOT NULL
        AND to_regclass('lighter_comment_messages') IS NOT NULL
        AND to_regclass('lighter_team_cursors') IS NOT NULL
        AND to_regclass('lighter_workspace_figma_oauth') IS NOT NULL
        AND to_regclass('lighter_workspace_figma_comments') IS NOT NULL
        AND to_regclass('lighter_review_history') IS NOT NULL
        AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('lighter_team_projects')
          AND attname='parent_id' AND NOT attisdropped)
        AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('lighter_team_projects')
          AND attname='repository_updated_at' AND NOT attisdropped) AS ready
    `);
    if (state.ready) return;
    for (const source of [
      "team-schema.sql",
      "team-layout-schema.sql",
      "team-comment-schema.sql",
      "team-editing-schema.sql",
      "figma-schema.sql",
      "review-history-schema.sql",
    ]) await db.query(await readFile(join(process.cwd(), "lib/server", source), "utf8"));
  }).catch((error: unknown) => { ready = undefined; throw error; });
  return ready;
}
