import "server-only";
import { readServerEnv } from "./env";
import { array, object, text } from "./inspection-request";

export type ToolCall = { id: string; name: string; arguments: string };
export type ToolDefinition = { name: string; description: string; parameters: object };
export type ModelMessage =
  | { role: "user" | "system"; content: string }
  | { role: "assistant"; content: string | null; calls: ToolCall[] }
  | { role: "tool"; callId: string; content: string };
export type InspectionModel = (
  messages: readonly ModelMessage[], tools: ToolDefinition[], signal: AbortSignal,
) => Promise<{ content: string | null; calls: ToolCall[] }>;

export class InspectionModelError extends Error {
  constructor(readonly code: string, message: string, readonly status?: number) { super(message); }
}

export function configuredInspectionModel(): InspectionModel {
  const config = readServerEnv();
  if ("error" in config || !config.apiKey) throw new Error("기존 AI 서버 설정을 확인해 주세요.");
  if (config.provider !== "deepseek") throw new Error("현재 흐름 검사에서 지원하는 제공자는 DeepSeek입니다.");
  return chatInspectionModel("deepseek", config.apiKey, config.model);
}

export function configuredPersonalInspectionModel(): InspectionModel {
  const apiKey = process.env.LIGHTER_PERSONAL_OPENAI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  return apiKey
    ? chatInspectionModel("openai", apiKey, process.env.LIGHTER_PERSONAL_OPENAI_MODEL?.trim() || "gpt-4.1-mini")
    : configuredInspectionModel();
}

function chatInspectionModel(provider: "openai" | "deepseek", apiKey: string, model: string): InspectionModel {
  return async (messages, tools, signal) => {
    const endpoint = provider === "openai" ? "https://api.openai.com/v1/chat/completions" : "https://api.deepseek.com/chat/completions";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model, stream: false, temperature: 0,
        ...(provider === "deepseek" ? { thinking: { type: "disabled" }, max_tokens: 2800 } : { max_completion_tokens: 2800 }),
        response_format: { type: "json_object" },
        messages: messages.map((message) => {
          if (message.role === "tool") return { role: "tool", tool_call_id: message.callId, content: message.content };
          if (message.role !== "assistant") return message;
          return { role: "assistant", content: message.content, tool_calls: message.calls.map((call) => ({
            id: call.id, type: "function", function: { name: call.name, arguments: call.arguments },
          })) };
        }),
        ...(tools.length ? { tools: tools.map((definition) => ({ type: "function", function: definition })) } : {}),
      }),
      cache: "no-store", redirect: "error", signal,
    });
    if (response.status === 401 || response.status === 403) throw new InspectionModelError("provider_http", "AI 인증에 실패했습니다. 기존 서버 키 설정을 확인해 주세요.", response.status);
    if (!response.ok) throw new InspectionModelError("provider_http", `AI 요청에 실패했습니다 (HTTP ${response.status}). 다시 시도해 주세요.`, response.status);
    const body = await response.json().catch(() => { throw new InspectionModelError("provider_json", "AI 응답 형식을 읽지 못했습니다."); });
    const choice = body?.choices?.[0];
    const message = choice?.message;
    if (!object(message) || (choice.finish_reason !== "stop" && choice.finish_reason !== "tool_calls")) {
      throw new InspectionModelError(choice?.finish_reason === "length" ? "provider_length" : "provider_shape", "AI 응답을 읽지 못했습니다. 다시 시도해 주세요.");
    }
    const rawCalls = message.tool_calls ?? [];
    if (!array(rawCalls, 10) || (choice.finish_reason === "tool_calls" && !rawCalls.length)) throw new InspectionModelError("tool_shape", "AI 도구 요청 형식이 올바르지 않습니다.");
    const calls = rawCalls.map((call) => {
      if (!object(call) || call.type !== "function" || !text(call.id, 150) || !object(call.function) ||
          !text(call.function.name, 80) || !text(call.function.arguments, 1600)) {
        throw new InspectionModelError("tool_shape", "AI 도구 요청 형식이 올바르지 않습니다.");
      }
      return { id: call.id, name: call.function.name, arguments: call.function.arguments };
    });
    return { calls, content: typeof message.content === "string" ? message.content : null };
  };
}
