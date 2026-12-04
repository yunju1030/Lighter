import type { NextRequest } from "next/server";
import { hasControl } from "../../../../lib/import-project";
import { boundedJson } from "../../../../lib/server/bounded-json";
import { object } from "../../../../lib/server/inspection-request";
import { joinTeam, teamJson, teamWriteAllowed } from "../../../../lib/server/team-projects";
import { displayNameError, normalizeTeamCode } from "../../../../lib/team-project";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!teamWriteAllowed(request)) return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
  const input = await boundedJson(request, 2000);
  if (!object(input)) return teamJson({ error: "참여 코드와 표시 이름을 입력해 주세요." }, 400);
  const name = typeof input.displayName === "string" ? input.displayName.trim() : "";
  const nameError = displayNameError(name);
  if (nameError || hasControl(name)) return teamJson({ error: nameError || "표시 이름을 다시 입력해 주세요." }, 400);
  const code = typeof input.code === "string" ? normalizeTeamCode(input.code) : "";
  const wrongCode = { error: "참여 코드가 올바르지 않습니다. 코드를 확인하고 다시 입력해 주세요." };
  if (!/^[A-F0-9]{16}$/.test(code)) return teamJson(wrongCode, 400);
  try { return await joinTeam(request, code, name) ?? teamJson(wrongCode, 404); }
  catch { return teamJson({ error: "팀에 참여하지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, 503); }
}
