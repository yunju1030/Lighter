import type { NextRequest } from "next/server";
import { boundedJson } from "../../../../../lib/server/bounded-json";
import { moveTeamFrames, readFramePositions } from "../../../../../lib/server/team-layout";
import { idPattern, teamJson, teamWriteAllowed } from "../../../../../lib/server/team-projects";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!teamWriteAllowed(request)) return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
  const { id } = await params;
  const denied = { error: "팀 캔버스에 접근할 수 없습니다." };
  if (!idPattern.test(id)) return teamJson(denied, 404);
  const positions = readFramePositions(await boundedJson(request, 128 * 1024));
  if (!positions) return teamJson({ error: "이동할 페이지와 위치를 확인해 주세요." }, 400);
  try {
    const result = await moveTeamFrames(request, id, positions);
    if (!result) return teamJson(denied, 404);
    return result.layout ? teamJson(result.layout) : teamJson({ error: "프로젝트에서 해당 페이지를 찾을 수 없습니다." }, 409);
  } catch {
    return teamJson({ error: "페이지 위치를 저장하지 못했습니다. 다시 시도해 주세요." }, 503);
  }
}
