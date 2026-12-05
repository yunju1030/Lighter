import { boundedJson } from "../../../../lib/server/bounded-json";
import { inspectScope, type InspectionScopeRequest } from "../../../../lib/server/inspect-scope";
import { personalEvidenceVersion } from "../../../../lib/server/personal-evidence";

export const runtime = "nodejs";
export function GET() {
  try { return Response.json({ version: personalEvidenceVersion() }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "SQLite 검사 근거를 열지 못했습니다." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const body = await boundedJson(request, 450_000) as InspectionScopeRequest | null;
  return inspectScope(body, request.signal);
}
