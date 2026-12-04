import type { NextRequest } from "next/server";
import { boundedJson } from "../../../../../lib/server/bounded-json";
import { TeamEditError, readTeamEdit, readTeamWorktree, teamEditingCommand } from "../../../../../lib/server/team-editing";
import { idPattern, teamJson, teamWriteAllowed } from "../../../../../lib/server/team-projects";

export const runtime = "nodejs";
const denied = { error: "팀 편집에 접근할 수 없습니다." };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idPattern.test(id)) return teamJson(denied, 404);
  try {
    const worktree = await readTeamWorktree(request, id);
    return worktree ? teamJson(worktree) : teamJson(denied, 404);
  } catch { return teamJson({ error: "공유 작업본을 불러오지 못했습니다." }, 503); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idPattern.test(id) || !teamWriteAllowed(request)) return teamJson(denied, 403);
  const input = readTeamEdit(await boundedJson(request, 460_000), id);
  if (!input) return teamJson({ error: "편집 요청을 확인해 주세요." }, 400);
  try { return teamJson(await teamEditingCommand(request, id, input)); }
  catch (error) {
    if (error instanceof TeamEditError) return teamJson({ error: error.message }, error.status);
    return teamJson({ error: "팀 편집 요청을 완료하지 못했습니다. 다시 시도해 주세요." }, 503);
  }
}
