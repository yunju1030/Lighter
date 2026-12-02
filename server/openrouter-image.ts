export const defaultImageModel = "openrouter/free";
export const imageModel = () => process.env.OPENROUTER_MODEL?.trim() || defaultImageModel;
export const imageAnalysisConfigured = () => Boolean(process.env.OPENROUTER_API_KEY?.trim());

export async function requestImageReview(input: {
  model: string; instructions: string; image: Buffer; schema: object;
}, request = fetch) {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new Error("서버에 OPENROUTER_API_KEY를 설정해 주세요.");
  let response: Response;
  try {
    response = await request("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(75_000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        max_tokens: 3600,
        provider: { require_parameters: true, ...(input.model === defaultImageModel && { max_price: { prompt:0, completion:0, image:0, request:0 } }) },
        messages: [
          { role: "system", content: input.instructions },
          { role: "user", content: [
            { type: "text", text: "이 스크린샷에서 판정기준표에 해당하는 구체적인 근거를 찾아 주세요." },
            { type: "image_url", image_url: { url: "data:image/jpeg;base64," + input.image.toString("base64") } },
          ] },
        ],
        response_format: { type:"json_schema", json_schema:{ name:"lighter_image_review", strict:true, schema:input.schema } },
      }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new Error("OpenRouter 응답 시간이 초과됐어요. 다시 시도해 주세요.");
    throw new Error("OpenRouter에 연결할 수 없어요. 다시 시도해 주세요.");
  }
  if (response.status === 402) throw new Error("OpenRouter 잔액 또는 키의 지출 한도를 확인해 주세요.");
  if (response.status === 429) throw new Error("OpenRouter 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.");
  if (response.status === 401 || response.status === 403) throw new Error("OpenRouter API 키 또는 모델 접근 권한을 확인해 주세요.");
  if ([400,404,503].includes(response.status)) throw new Error("OpenRouter 모델 이름과 이미지 입력·구조화 출력 지원 여부를 확인해 주세요.");
  if (!response.ok) throw new Error("OpenRouter 요청에 실패했어요. 다시 시도해 주세요.");
  try {
    const data = await response.json();
    const choice = data.choices?.[0];
    if (data.error || choice?.error || choice?.finish_reason !== "stop" || choice.message?.refusal || typeof choice.message?.content !== "string") throw new Error();
    const model = typeof data.model === "string" && /^[a-z0-9][a-z0-9_.:/-]{0,200}$/i.test(data.model) ? data.model : null;
    return { value:JSON.parse(choice.message.content), model };
  } catch {
    throw new Error("OpenRouter 결과가 불완전하거나 형식이 올바르지 않아요. 다시 시도해 주세요.");
  }
}
