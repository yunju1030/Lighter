import type { NextRequest } from "next/server";
import { inspectTeam } from "../../../../../lib/server/team-inspection";
import { idPattern, teamJson, teamWriteAllowed } from "../../../../../lib/server/team-projects";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!teamWriteAllowed(request)) return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
  const { id } = await params;
  const version = request.nextUrl.searchParams.get("version");
  if (!idPattern.test(id) || !version || !/^\d{1,19}$/.test(version)) return teamJson({ error: "작업본을 확인해 주세요." }, 400);
  try {
    return await inspectTeam(request, id, version);
  } catch {
    return teamJson({ error: "공유 작업본의 검사를 완료하지 못했습니다. 다시 시도해 주세요." }, 503);
  }
}
