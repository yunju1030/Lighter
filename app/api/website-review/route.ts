import { auth, validAccountId } from "../../../server/auth";
import { claudeConfigured, reviewWebsite, ReviewError } from "../../../server/claude-review";
import { maxChars, maxFiles, type ReviewFile } from "../../website/ai-pick";

export const runtime = "nodejs";
export const maxDuration = 300;

const perHour = Number(process.env.AI_REVIEW_LIMIT_PER_HOUR) || 5;
const calls = new Map<string, number[]>();
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json({ configured: claudeConfigured() });
}

export async function POST(request: Request) {
  if (!claudeConfigured()) return json({ error: "AI 검토가 설정되지 않았어요. 규칙 검사 결과만 표시합니다." }, 503);
  const session = await auth();
  const user = (session?.user as { id?: string } | undefined)?.id;
  if (!validAccountId(user)) return json({ error: "AI 검토는 로그인한 계정 프로젝트에서 사용할 수 있어요." }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > maxChars * 4 + 64 * 1024) return json({ error: "요청 용량이 너무 커요." }, 413);

  const now = Date.now();
  const recent = (calls.get(user!) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= perHour) {
    const wait = Math.ceil((3_600_000 - (now - recent[0])) / 60_000);
    return json({ error: `AI 검토는 1시간에 ${perHour}번까지 할 수 있어요. 약 ${wait}분 뒤 다시 시도해 주세요.` }, 429);
  }

  let body: { name?: unknown; entry?: unknown; files?: unknown; skipped?: unknown };
  try { body = await request.json(); } catch { return json({ error: "입력 내용을 확인해 주세요." }, 400); }
  const files = Array.isArray(body.files) ? body.files.filter((f): f is ReviewFile =>
    typeof f?.path === "string" && typeof f?.text === "string" && f.path.length <= 300).slice(0, maxFiles) : [];
  let total = 0;
  const limited = files.filter((f) => (total += f.text.length) <= maxChars);
  if (!limited.length) return json({ error: "검토할 파일이 없어요." }, 400);

  recent.push(now);
  calls.set(user!, recent);
  try {
    const review = await reviewWebsite({
      name: typeof body.name === "string" ? body.name.slice(0, 120) : "website",
      entry: typeof body.entry === "string" ? body.entry.slice(0, 300) : "",
      files: limited, skipped: Number(body.skipped) || 0,
    });
    return json(review);
  } catch (error) {
    return json({ error: error instanceof ReviewError ? error.message : "AI 검토에 실패했어요. 규칙 검사 결과만 표시합니다." }, 502);
  }
}
