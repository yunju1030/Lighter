import { auth, authConfigured, validAccountId } from "../../../../server/auth";
import { finishFigma } from "../../../../lib/server/figma-oauth";
import { Problem } from "../../../../../server/project-access";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const user = authConfigured() ? (await auth())?.user?.id : undefined;
  if (!user || !validAccountId(user)) return new Response("연결을 시작한 Lighter 계정으로 다시 로그인해 주세요.", { status: 401, headers });
  try {
    const target = await finishFigma(user, new URL(request.url).searchParams.get("state") ?? "");
    return new Response(null, { status: 303, headers: { ...headers, Location: target.href } });
  } catch (error) {
    return new Response(error instanceof Problem ? error.message : "Figma 연결을 완료하지 못했어요.", { status: 400, headers });
  }
}
