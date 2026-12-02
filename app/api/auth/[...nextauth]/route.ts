import { Auth } from "@auth/core";
import { authConfig, authConfigured } from "../../../../server/auth";

export const runtime = "nodejs";

function handle(request: Request) {
  if (!authConfigured()) return Response.json({ error: "계정 연결 설정이 필요해요." }, { status: 503 });
  // NextRequest normalizes loopback IPs to localhost. OAuth must use the literal browser origin.
  const incoming = new URL(request.url);
  const url = new URL(incoming.pathname + incoming.search, process.env.AUTH_URL || incoming.origin);
  return Auth(new Request(url, request), authConfig());
}

export { handle as GET, handle as POST };
