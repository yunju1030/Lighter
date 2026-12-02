export const openAIModel = () => process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini";
export const openAIConfigured = () => Boolean(process.env.OPENAI_API_KEY?.trim());

export class OpenAIError extends Error {}

export async function completeReview(input: {
  model: string;
  instructions: string;
  text: string;
  image?: Buffer;
  schemaName: string;
  schema: object;
  maxTokens: number;
}, request = fetch) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new OpenAIError("서버에 OPENAI_API_KEY를 설정해 주세요.");
  const content = input.image
    ? [{ type: "text", text: input.text }, { type: "image_url", image_url: {
      url: "data:image/jpeg;base64," + input.image.toString("base64"), detail: "high",
    } }]
    : input.text;
  let response: Response;
  try {
    response = await request("https://api.openai.com/v1/chat/completions", {
      method: "POST", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(55_000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model, store: false, max_completion_tokens: input.maxTokens,
        messages: [{ role: "system", content: input.instructions }, { role: "user", content }],
        response_format: { type: "json_schema", json_schema: { name: input.schemaName, strict: true, schema: input.schema } },
      }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new OpenAIError("OpenAI 응답 시간이 초과됐어요. 다시 시도해 주세요.");
    throw new OpenAIError("OpenAI에 연결할 수 없어요. 다시 시도해 주세요.");
  }
  if (response.status === 429) throw new OpenAIError("OpenAI 호출 한도에 도달했어요. 사용량을 확인한 뒤 다시 시도해 주세요.");
  if ([401, 403].includes(response.status)) throw new OpenAIError("OpenAI 키 또는 모델 접근 권한을 확인해 주세요.");
  if ([400, 404].includes(response.status)) throw new OpenAIError("OpenAI 모델 이름과 입력·구조화 출력 지원 여부를 확인해 주세요.");
  if (!response.ok) throw new OpenAIError("OpenAI 요청에 실패했어요. 다시 시도해 주세요.");
  try {
    const data = await response.json();
    const choice = data.choices?.[0];
    if (choice?.finish_reason !== "stop" || choice.message?.refusal || typeof choice.message?.content !== "string") throw new Error();
    const model = typeof data.model === "string" && /^[a-z0-9][a-z0-9_.:-]{0,200}$/i.test(data.model) ? data.model : null;
    return { value: JSON.parse(choice.message.content), model };
  } catch {
    throw new OpenAIError("OpenAI 결과가 불완전하거나 형식이 올바르지 않아요. 다시 시도해 주세요.");
  }
}
