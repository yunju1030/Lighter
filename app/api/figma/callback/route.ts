import { figmaConfig, receiveFigma } from "../../../../server/figma-auth";
import { Problem } from "../../../../server/project-access";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const headers = { "Cache-Control":"no-store","Referrer-Policy":"no-referrer" };
  const config = figmaConfig();
  if (!config) return new Response("Figma OAuth 설정이 필요합니다.",{status:503,headers});
  const query = new URL(request.url).searchParams;
  if (query.size === 0) return new Response(null,{status:204,headers:{...headers,"X-Lighter-Figma-Callback":"ready"}});
  if (query.has("error")) {
    const denied = query.get("error") === "access_denied";
    return new Response(denied ? "Figma 연결이 취소되었어요. LIGHTER에서 다시 연결할 수 있어요." : "Figma 앱의 권한과 등록된 콜백 주소를 확인해 주세요.",{status:400,headers});
  }
  try {
    const target = await receiveFigma(query.get("state")??"",query.get("code")??"");
    return new Response(null,{status:303,headers:{...headers,Location:target.toString()}});
  } catch (error) {
    return new Response(error instanceof Problem ? error.message : "Figma 연결을 완료하지 못했습니다. Lighter에서 연결을 다시 시작해 주세요.",{status:error instanceof Problem ? error.status : 503,headers});
  }
}
