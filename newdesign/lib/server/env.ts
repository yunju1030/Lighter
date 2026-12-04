import "server-only";

export function readServerEnv() {
  const provider = process.env.LIGHTER_AI_PROVIDER?.trim().toLowerCase() || "openai";
  if (provider === "deepseek") {
    const model = process.env.DEEPSEEK_MODEL?.trim() || "deepseek-flash";
    if (model !== "deepseek-flash" && model !== "deepseek-v4-pro") return { error: "invalid-model" } as const;
    return { provider, keyName: "DEEPSEEK_API_KEY", apiKey: process.env.DEEPSEEK_API_KEY?.trim(), model } as const;
  }
  if (provider !== "openai") return { error: "invalid-provider" } as const;
  return {
    provider, keyName: "LIGHTER_AI_API_KEY",
    apiKey: process.env.LIGHTER_AI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim(),
    model: process.env.LIGHTER_AI_MODEL?.trim() || "gpt-4.1-mini",
  } as const;
}
