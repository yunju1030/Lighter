import "server-only";
import type { CursorPoint } from "../team-presence";
import { configuredNeon } from "./neon";

export async function moveCursor(team: string, id: string, session: string, sequence: number,
  point: CursorPoint | null, signal: AbortSignal) {
  const sql = configuredNeon(signal);
  const [result] = await sql`WITH member AS (
    SELECT m.id FROM lighter_team_projects p
    JOIN lighter_team_members m ON m.team_id = COALESCE(p.parent_id, p.id)
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${team}::uuid AND s.token_hash = ${session} AND s.expires_at > now()
  ), prune AS (
    DELETE FROM lighter_team_cursors WHERE ${sequence % 64 === 1} AND EXISTS (SELECT 1 FROM member)
      AND updated_at < now() - interval '1 minute' AND (team_id, id) <> (${team}::uuid, ${id}::uuid)
  ), moved AS (
    INSERT INTO lighter_team_cursors (team_id, id, member_id, sequence, point)
    SELECT ${team}::uuid, ${id}::uuid, member.id, ${sequence}, ${point ? JSON.stringify(point) : null}::jsonb FROM member
    WHERE EXISTS (SELECT 1 FROM lighter_team_cursors WHERE team_id = ${team}::uuid AND id = ${id}::uuid)
      OR (SELECT count(*) FROM lighter_team_cursors WHERE team_id = ${team}::uuid
        AND updated_at > now() - interval '5.5 seconds') < 100
    ON CONFLICT (team_id, id) DO UPDATE SET sequence = EXCLUDED.sequence, point = EXCLUDED.point, updated_at = now()
      WHERE lighter_team_cursors.member_id = EXCLUDED.member_id AND lighter_team_cursors.sequence < EXCLUDED.sequence
  ) SELECT EXISTS (SELECT 1 FROM member) AS allowed`;
  return Boolean(result?.allowed);
}
