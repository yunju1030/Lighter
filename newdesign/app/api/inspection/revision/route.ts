import { generateReviewRevision, readRevisionInput } from "../../../../lib/server/review-revision";
import { boundedJson } from "../../../../lib/server/bounded-json";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const input = readRevisionInput(await boundedJson(request, 130_000));
  if (!input) return Response.json({ error: "검토 항목의 코드 범위를 확인할 수 없습니다." }, { status: 400 });
  try {
    const proposal = await generateReviewRevision(input, request.signal, new URL(request.url).searchParams.get("source") === "finding");
    if (proposal) return Response.json(proposal);
    return Response.json({ error: "AI가 검증할 수 있는 코드 범위로 수정안을 반환하지 않았습니다. 다시 요청해 주세요." }, { status: 502 });
  } catch (error) {
    return Response.json({ error: error instanceof Error && /[가-힣]/.test(error.message)
      ? error.message : "AI 수정안을 생성하지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
  }
}
