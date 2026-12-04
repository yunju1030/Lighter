import { readCopyRequest } from "../../../lib/copy-suggestion";
import { generateCopySuggestion } from "../../../lib/server/copy-suggestion";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  // Next can normalize request.url to localhost even when the tab uses 127.0.0.1.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const originHost = origin && URL.canParse(origin) ? new URL(origin).host : null;
  if (origin && originHost !== host) {
    return Response.json({ error: "invalid-origin" }, { status: 403 });
  }
  const json = await request.json().catch(() => null);
  const input = readCopyRequest(json);
  if (!input) return Response.json({ error: "invalid-request" }, { status: 400 });

  try {
    const result = await generateCopySuggestion(input, request.signal);
    const unavailable = result.error === "not-configured" || result.error === "invalid-model" || result.error === "invalid-provider";
    return Response.json(result, { status: unavailable ? 503 : result.error ? 502 : 200 });
  } catch {
    return Response.json({ error: "request-failed" }, { status: 502 });
  }
}
