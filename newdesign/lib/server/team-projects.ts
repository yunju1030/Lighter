import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { configuredNeon } from "./neon";
import { auth, authConfigured, validAccountId } from "../../server/auth";
import type { TeamLink, TeamProject, TeamSnapshot } from "../team-project";
import { projectDetails } from "../project-details";

export const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const cookieName = "lighter-team-session";
const tokenPattern = /^[a-f0-9]{64}$/;
const sessionAge = 180 * 24 * 60 * 60;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

function sessionToken(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  return token && tokenPattern.test(token) ? token : null;
}

async function accountHash() {
  const id = authConfigured() ? (await auth())?.user?.id : undefined;
  return validAccountId(id) ? tokenHash("account:" + id) : null;
}

export async function teamSessionHash(request: NextRequest) {
  const account = await accountHash();
  if (account) return account;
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
  const account = await accountHash();
  const token = account ? null : sessionToken(request) ?? randomBytes(32).toString("hex");
  const hash = account ?? tokenHash(token!);
  const id = snapshot.project.id.slice(8);
  const code = randomBytes(8).toString("hex").toUpperCase();
  const expires = new Date(Date.now() + sessionAge * 1000).toISOString();
  // The ZIP, snapshot, invite and creator membership commit together.
  await sql`WITH guest AS (
    INSERT INTO lighter_team_sessions (id, token_hash, expires_at)
    VALUES (${randomUUID()}::uuid, ${hash}, ${expires}::timestamptz)
    ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
    RETURNING id
  ), created AS (
    INSERT INTO lighter_team_projects (id, code, archive, snapshot)
    VALUES (${id}::uuid, ${code}, decode(${archive.toString("base64")}, 'base64'), ${JSON.stringify(snapshot)}::jsonb)
    RETURNING id
  ) INSERT INTO lighter_team_members (id, team_id, session_id, display_name, role)
    SELECT ${randomUUID()}::uuid, created.id, guest.id, ${displayName}, 'owner' FROM created, guest`;
  return token ? sessionResponse(request, { id }, token, 201) : teamJson({ id }, 201);
}

export async function createTeamReview(request: NextRequest, parent: string, snapshot: TeamSnapshot, archive: Buffer) {
  const hash = await teamSessionHash(request);
  if (!hash || !idPattern.test(parent)) return teamJson({ error: "팀 프로젝트에 접근할 수 없습니다." }, 404);
  const sql = configuredNeon(request.signal);
  const [row] = await sql`INSERT INTO lighter_team_projects (id, parent_id, code, archive, snapshot)
    SELECT ${snapshot.project.id.slice(8)}::uuid, COALESCE(p.parent_id,p.id), ${randomBytes(8).toString("hex").toUpperCase()},
      decode(${archive.toString("base64")}, 'base64'), ${JSON.stringify(snapshot)}::jsonb
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = COALESCE(p.parent_id,p.id)
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${parent}::uuid AND s.token_hash = ${hash} AND s.expires_at > now()
    RETURNING id::text`;
  return row ? teamJson({ id: row.id }, 201) : teamJson({ error: "팀 프로젝트에 접근할 수 없습니다." }, 404);
}

export async function joinTeam(request: NextRequest, code: string, displayName: string) {
  const sql = configuredNeon(request.signal);
  const account = await accountHash();
  const token = account ? null : sessionToken(request) ?? randomBytes(32).toString("hex");
  const hash = account ?? tokenHash(token!);
  const expires = new Date(Date.now() + sessionAge * 1000).toISOString();
  const [row] = await sql`WITH team AS (
    SELECT id FROM lighter_team_projects WHERE code = ${code} AND parent_id IS NULL
  ), guest AS (
    INSERT INTO lighter_team_sessions (id, token_hash, expires_at)
    SELECT ${randomUUID()}::uuid, ${hash}, ${expires}::timestamptz FROM team
    ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
    RETURNING id
  ) INSERT INTO lighter_team_members (id, team_id, session_id, display_name, role)
    SELECT ${randomUUID()}::uuid, team.id, guest.id, ${displayName}, 'member' FROM team, guest
    ON CONFLICT (team_id, session_id) DO UPDATE SET session_id = EXCLUDED.session_id
    RETURNING team_id::text AS id`;
  return row ? token ? sessionResponse(request, { id: row.id }, token, 200) : teamJson({ id: row.id }) : null;
}

export async function listTeams(request: NextRequest, repository = false): Promise<TeamLink[] | null> {
  const expected = request.headers.get("X-Lighter-Account");
  const hash = expected === null ? await teamSessionHash(request) : await accountHash();
  if (expected !== null && hash !== tokenHash("account:" + expected)) return null;
  if (!hash) return [];
  const sql = configuredNeon(request.signal);
  if (repository) {
    const rows = await sql`SELECT p.id::text, p.snapshot #>> '{project,name}' AS name,
      root.snapshot #>> '{project,name}' AS team_name, COALESCE(p.repository_updated_at,p.created_at) AS updated_at,
      p.snapshot #> '{project,figma}' AS figma,
      CASE WHEN p.snapshot #>> '{inspectionCache,version}' = p.work_version::text
        THEN p.snapshot #> '{inspectionCache,review}' END AS review
      FROM lighter_team_projects p JOIN lighter_team_projects root ON root.id=COALESCE(p.parent_id,p.id)
      JOIN lighter_team_members m ON m.team_id=root.id JOIN lighter_team_sessions s ON s.id=m.session_id
      WHERE s.token_hash=${hash} AND s.expires_at>now() ORDER BY updated_at DESC`;
    return rows.map(({ id, name, team_name, updated_at, figma, review }) => ({
      id, name, teamName: team_name, updatedAt: new Date(updated_at).toISOString(),
      details: projectDetails({ project: { figma }, personalImportReview: review ?? undefined }),
    }));
  }
  const rows = await sql`SELECT p.id::text, p.snapshot->'project'->>'name' AS name
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = p.id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE s.token_hash = ${hash} AND s.expires_at > now() AND p.parent_id IS NULL
    ORDER BY p.created_at DESC`;
  return rows as TeamLink[];
}

export async function getTeamProject(request: NextRequest, id: string): Promise<TeamProject | null> {
  const hash = await teamSessionHash(request);
  if (!hash) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`SELECT p.snapshot - 'inspectionLease' - 'inspectionProgress' AS snapshot, p.work_version::text AS version, m.id::text, m.display_name, m.role, root.id::text AS group_id,
    CASE WHEN m.role = 'owner' THEN root.code END AS code,
    (SELECT jsonb_agg(jsonb_build_object('id', r.id, 'name', r.snapshot->'project'->>'name') ORDER BY r.created_at)
      FROM lighter_team_projects r WHERE r.id=root.id OR r.parent_id=root.id) AS reviews
    FROM lighter_team_projects p JOIN lighter_team_projects root ON root.id = COALESCE(p.parent_id,p.id)
    JOIN lighter_team_members m ON m.team_id = root.id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${id}::uuid AND s.token_hash = ${hash} AND s.expires_at > now()`;
  return row ? { snapshot: row.snapshot, workVersion: row.version, member: { id: row.id, displayName: row.display_name, role: row.role },
    code: row.code ?? undefined, groupId: row.group_id, reviews: row.reviews ?? [] } : null;
}

export async function getTeamArchive(request: NextRequest, id: string) {
  const hash = await teamSessionHash(request);
  if (!hash) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`SELECT encode(p.archive, 'base64') AS archive
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = COALESCE(p.parent_id,p.id)
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${id}::uuid AND s.token_hash = ${hash} AND s.expires_at > now()`;
  return row ? new Uint8Array(Buffer.from(row.archive, "base64")) : null;
}
