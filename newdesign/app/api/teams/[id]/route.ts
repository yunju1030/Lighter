import type { NextRequest } from "next/server";
import { getTeamArchive, getTeamProject, idPattern, teamJson, teamPrivateHeaders } from "../../../../lib/server/team-projects";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const unavailable = { error: "팀 프로젝트를 열 수 없습니다. 참여 코드로 먼저 입장해 주세요." };
  if (!idPattern.test(id)) return teamJson(unavailable, 404);
  try {
    if (request.nextUrl.searchParams.get("archive") === "1") {
      const bytes = await getTeamArchive(request, id);
      return bytes ? new Response(bytes, { headers: { ...teamPrivateHeaders, "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="team-project.zip"' } }) : teamJson(unavailable, 404);
    }
    const team = await getTeamProject(request, id);
    return team ? teamJson(team) : teamJson(unavailable, 404);
  } catch {
    return teamJson({ error: "팀 프로젝트를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, 503);
  }
}
