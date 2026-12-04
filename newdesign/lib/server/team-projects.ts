import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { configuredNeon } from "./neon";
import type { TeamLink, TeamProject, TeamSnapshot } from "../team-project";

export const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const cookieName = "lighter-team-session";
const tokenPattern = /^[a-f0-9]{64}$/;
const sessionAge = 180 * 24 * 60 * 60;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

function sessionToken(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  return token && tokenPattern.test(token) ? token : null;
}

export function teamSessionHash(request: NextRequest) {
  const token = sessionToken(request);
  return token ? tokenHash(token) : null;
}

export function teamWriteAllowed(request: Request) {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  return !origin || origin === `${url.protocol}//${request.headers.get("host") ?? url.host}`;
}

export const teamPrivateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function teamJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: teamPrivateHeaders });
}

function sessionResponse(request: NextRequest, payload: unknown, token: string, status: number) {
  const response = teamJson(payload, status);
  response.cookies.set(cookieName, token, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: sessionAge,
  });
  return response;
}

export async function createTeam(request: NextRequest, snapshot: TeamSnapshot, archive: Buffer, displayName: string) {
  const sql = configuredNeon(request.signal);
  const token = sessionToken(request) ?? randomBytes(32).toString("hex");
  const id = snapshot.project.id.slice(8);
  const code = randomBytes(8).toString("hex").toUpperCase();
  const expires = new Date(Date.now() + sessionAge * 1000).toISOString();
  // The ZIP, snapshot, invite and creator membership commit together.
  await sql`WITH guest AS (
    INSERT INTO lighter_team_sessions (id, token_hash, expires_at)
    VALUES (${randomUUID()}::uuid, ${tokenHash(token)}, ${expires}::timestamptz)
    ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
    RETURNING id
  ), created AS (
    INSERT INTO lighter_team_projects (id, code, archive, snapshot)
    VALUES (${id}::uuid, ${code}, decode(${archive.toString("base64")}, 'base64'), ${JSON.stringify(snapshot)}::jsonb)
    RETURNING id
  ) INSERT INTO lighter_team_members (id, team_id, session_id, display_name, role)
    SELECT ${randomUUID()}::uuid, created.id, guest.id, ${displayName}, 'owner' FROM created, guest`;
  return sessionResponse(request, { id }, token, 201);
}

export async function joinTeam(request: NextRequest, code: string, displayName: string) {
  const sql = configuredNeon(request.signal);
  const token = sessionToken(request) ?? randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + sessionAge * 1000).toISOString();
  const [row] = await sql`WITH team AS (
    SELECT id FROM lighter_team_projects WHERE code = ${code}
  ), guest AS (
    INSERT INTO lighter_team_sessions (id, token_hash, expires_at)
    SELECT ${randomUUID()}::uuid, ${tokenHash(token)}, ${expires}::timestamptz FROM team
    ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
    RETURNING id
  ) INSERT INTO lighter_team_members (id, team_id, session_id, display_name, role)
    SELECT ${randomUUID()}::uuid, team.id, guest.id, ${displayName}, 'member' FROM team, guest
    ON CONFLICT (team_id, session_id) DO UPDATE SET session_id = EXCLUDED.session_id
    RETURNING team_id::text AS id`;
  return row ? sessionResponse(request, { id: row.id }, token, 200) : null;
}

export async function listTeams(request: NextRequest): Promise<TeamLink[]> {
  const token = sessionToken(request);
  if (!token) return [];
  const sql = configuredNeon(request.signal);
  const rows = await sql`SELECT p.id::text, p.snapshot->'project'->>'name' AS name
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = p.id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE s.token_hash = ${tokenHash(token)} AND s.expires_at > now()
    ORDER BY p.created_at DESC`;
  return rows as TeamLink[];
}

export async function getTeamProject(request: NextRequest, id: string): Promise<TeamProject | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`SELECT p.snapshot, m.id::text, m.display_name, m.role,
    CASE WHEN m.role = 'owner' THEN p.code END AS code
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = p.id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${id}::uuid AND s.token_hash = ${tokenHash(token)} AND s.expires_at > now()`;
  return row ? { snapshot: row.snapshot, member: { id: row.id, displayName: row.display_name, role: row.role },
    code: row.code ?? undefined } : null;
}

export async function getTeamArchive(request: NextRequest, id: string) {
  const token = sessionToken(request);
  if (!token) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`SELECT encode(p.archive, 'base64') AS archive
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = p.id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${id}::uuid AND s.token_hash = ${tokenHash(token)} AND s.expires_at > now()`;
  return row ? new Uint8Array(Buffer.from(row.archive, "base64")) : null;
}
