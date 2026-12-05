import "server-only";
import type { NextRequest } from "next/server";
import type { ScreenId } from "../domain";
import type { TeamLayout } from "../team-layout";
import { object } from "./inspection-request";
import { configuredNeon } from "./neon";
import { teamSessionHash } from "./team-projects";

export function readFramePositions(input: unknown): TeamLayout["positions"] | null {
  if (!object(input) || !object(input.positions)) return null;
  const entries = Object.entries(input.positions);
  if (entries.length === 0 || entries.length > 1000) return null;
  const coordinate = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1_000_000;
  const positions: TeamLayout["positions"] = {};
  for (const [id, point] of entries) {
    if (!/^screen:[\w-]{1,72}$/.test(id) || !object(point) || !coordinate(point.x) || !coordinate(point.y)) return null;
    positions[id as ScreenId] = { x: point.x, y: point.y };
  }
  return positions;
}

export async function moveTeamFrames(request: NextRequest, id: string, positions: TeamLayout["positions"]) {
  const token = await teamSessionHash(request);
  if (!token) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`WITH member AS (
      SELECT p.id, p.snapshot->'project'->'screens' AS screens FROM lighter_team_projects p
      JOIN lighter_team_members m ON m.team_id = COALESCE(p.parent_id, p.id)
      JOIN lighter_team_sessions s ON s.id = m.session_id
      WHERE p.id = ${id}::uuid AND s.token_hash = ${token} AND s.expires_at > now()
    ), patch AS (SELECT ${JSON.stringify(positions)}::jsonb AS positions), changed AS (
      INSERT INTO lighter_team_layouts (team_id, revision, positions)
      SELECT member.id, 1, patch.positions FROM member CROSS JOIN patch
      WHERE NOT EXISTS (
        SELECT jsonb_object_keys(patch.positions) EXCEPT SELECT frame->>'id' FROM jsonb_array_elements(member.screens) frame
      )
      ON CONFLICT (team_id) DO UPDATE SET revision = lighter_team_layouts.revision + 1,
        positions = lighter_team_layouts.positions || EXCLUDED.positions
      RETURNING revision::text, positions
    ) SELECT EXISTS(SELECT 1 FROM member) AS allowed, (SELECT to_jsonb(changed) FROM changed) AS layout`;
  return row.allowed ? { layout: row.layout as TeamLayout | null } : null;
}
