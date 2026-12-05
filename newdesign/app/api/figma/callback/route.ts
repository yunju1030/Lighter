import { figmaConfig } from "../../../../../server/figma-auth";
import { Problem } from "../../../../../server/project-access";
import { receiveFigma } from "../../../../lib/server/figma-oauth";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if (!figmaConfig()) return new Response("Figma OAuth 설정이 필요해요.", { status: 503, headers });
  const query = new URL(request.url).searchParams;
  if (!query.size) return new Response(null, { status: 204, headers: { ...headers, "X-Lighter-Figma-Callback": "ready" } });
  if (query.has("error")) return new Response("Figma 연결이 취소됐어요. Lighter에서 다시 연결해 주세요.", { status: 400, headers });
  try {
    const target = await receiveFigma(query.get("state") ?? "", query.get("code") ?? "");
    return new Response(null, { status: 303, headers: { ...headers, Location: target.href } });
  } catch (error) {
    return new Response(error instanceof Problem ? error.message : "Figma 연결을 완료하지 못했어요.", { status: 400, headers });
  }
}
