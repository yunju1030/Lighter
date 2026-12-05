import "server-only";
import { readFile } from "node:fs/promises";
import { transaction } from "../../server/db";

let ready: Promise<void> | undefined;

export function ensureWorkspaceSchema() {
  ready ??= transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(45916203)");
    const { rows: [state] } = await db.query<{ ready: boolean }>(`
      SELECT to_regclass('lighter_team_members') IS NOT NULL
        AND to_regclass('lighter_team_version_blobs') IS NOT NULL
        AND to_regclass('lighter_comment_messages') IS NOT NULL
        AND to_regclass('lighter_workspace_figma_oauth') IS NOT NULL
        AND to_regclass('lighter_workspace_figma_comments') IS NOT NULL
        AND to_regclass('lighter_review_history') IS NOT NULL
        AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('lighter_team_projects')
          AND attname='parent_id' AND NOT attisdropped) AS ready
    `);
    if (state.ready) return;
    for (const source of [
      new URL("./team-schema.sql", import.meta.url),
      new URL("./team-comment-schema.sql", import.meta.url),
      new URL("./team-editing-schema.sql", import.meta.url),
      new URL("./figma-schema.sql", import.meta.url),
      new URL("./review-history-schema.sql", import.meta.url),
    ]) await db.query(await readFile(source, "utf8"));
  }).catch((error: unknown) => { ready = undefined; throw error; });
  return ready;
}
