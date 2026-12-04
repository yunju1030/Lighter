import { readCopyAnswer, type CopyRequest } from "./copy-suggestion";

export async function requestCopySuggestion(input: CopyRequest, signal: AbortSignal) {
  const response = await fetch("/api/copy-suggestion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const data = await response.json();
  const invalidResponse = "AI 응답을 문구 제안으로 처리하지 못했습니다. 다시 요청하거나 직접 문구를 다듬을 수 있습니다.";
  if (!response.ok) {
    const key = data.keyName === "DEEPSEEK_API_KEY" ? data.keyName : "LIGHTER_AI_API_KEY";
    const errors: Record<string, string> = {
      "not-configured": `서버의 ${key}가 비어 있습니다. 키를 설정하고 서버를 다시 시작해 주세요.`,
      "authentication-failed": `AI 제공자가 인증을 거부했습니다. 서버의 ${key}와 API 권한을 확인해 주세요.`,
      "invalid-provider": "서버의 LIGHTER_AI_PROVIDER를 openai 또는 deepseek로 설정해 주세요.",
      "invalid-model": "AI 모델을 사용할 수 없습니다. 서버의 모델 ID와 접근 권한을 확인해 주세요.",
      "invalid-response": invalidResponse,
    };
    throw new Error(Object.hasOwn(errors, data.error) ? errors[data.error] : "AI 제안을 받지 못했습니다. 다시 시도해 주세요.");
  }
  const answer = readCopyAnswer(data.suggestion);
  if (!answer) throw new Error(invalidResponse);
  return answer;
}
