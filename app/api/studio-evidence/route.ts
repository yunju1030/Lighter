import { searchStudioEvidence } from "../../../server/studio-evidence";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = params.get("query") ?? "";
  const rule = params.get("rule") ?? undefined;
  if (query.length > 180 || rule && !/^[a-z_]{1,80}$/.test(rule)) {
    return Response.json({ error: "검색어를 확인해 주세요." }, { status: 400 });
  }
  return Response.json(searchStudioEvidence(query, rule));
}
