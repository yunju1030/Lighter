import { boundedJson } from "../../../lib/server/bounded-json";
import { insertReviewHistory, readHistoryEvent } from "../../../lib/server/review-history";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) {
    const url = new URL(request.url);
    // Next can normalize the loopback hostname in request.url to localhost.
    const host = request.headers.get("host") ?? url.host;
    if (origin !== `${url.protocol}//${host}`) return new Response(null, { status: 403 });
  }
  const event = readHistoryEvent(await boundedJson(request, 18_000));
  if (!event) return new Response(null, { status: 400 });
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return Response.json({ error: "not-configured" }, { status: 503 });
  try {
    await insertReviewHistory(event, databaseUrl, request.signal);
    return new Response(null, { status: 204 });
  } catch {
    return Response.json({ error: "history-write-failed" }, { status: 502 });
  }
}
