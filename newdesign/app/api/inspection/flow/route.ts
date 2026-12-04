import { runFlowInspection } from "../../../../lib/server/inspection-agent";
import { configuredInspectionModel } from "../../../../lib/server/inspection-model";
import { readInspectionRequest } from "../../../../lib/server/inspection-request";

export const runtime = "nodejs";

const maxBytes = 280_000;

export async function POST(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: "선택한 흐름의 입력이 필요합니다." }, { status: 400 });
  let raw = "";
  let size = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return Response.json({ error: "흐름 검사 입력이 너무 큽니다." }, { status: 413 });
      }
      raw += decoder.decode(value, { stream: true });
    }
    const input = readInspectionRequest(JSON.parse(raw + decoder.decode()));
    if (!input) return Response.json({ error: "선택한 흐름의 입력을 확인할 수 없습니다." }, { status: 400 });
    try {
      const { result } = await runFlowInspection(input, configuredInspectionModel(), request.signal);
      return Response.json(result);
    } catch (error) {
      const message = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "검사 대기 시간이 초과되었습니다. 다시 시도해 주세요."
        : error instanceof Error && /[가-힣]/.test(error.message)
          ? error.message : "검사를 완료하지 못했습니다. DB와 AI 연결을 확인한 뒤 다시 시도해 주세요.";
      return Response.json({ error: message }, { status: 502 });
    }
  } catch {
    return Response.json({ error: "검사 입력을 읽지 못했습니다." }, { status: 400 });
  }
}
