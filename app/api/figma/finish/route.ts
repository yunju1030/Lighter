import { auth, validAccountId } from "../../../../server/auth";
import { finishFigma } from "../../../../server/figma-auth";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const headers = { "Cache-Control":"no-store","Referrer-Policy":"no-referrer" };
  try {
    const session = await auth();
    const user = (session?.user as {id?:string}|undefined)?.id;
    if (!user || !validAccountId(user)) return new Response("같은 LIGHTER 계정으로 로그인한 뒤 다시 연결해 주세요.",{status:401,headers});
    const target = await finishFigma(new URL(request.url).searchParams.get("state")??"",user);
    return new Response(null,{status:303,headers:{...headers,Location:target.toString()}});
  } catch {
    return new Response("Figma 연결을 완료하지 못했습니다. 프로젝트에서 다시 연결해 주세요.",{status:400,headers});
  }
}
