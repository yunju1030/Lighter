export type LoginMethods = { email: boolean; google: boolean };

export function authReturn(value: unknown) {
  if (typeof value !== "string" || value.length > 500 || value.includes("\\") ||
      Array.from(value).some((character) => character.charCodeAt(0) <= 32)) return "/projects";
  if (value === "/") return value;
  if (!/^\/(?:start|personal|projects(?:\/[\da-f-]{36})?|teams(?:\/(?:new|join|[\da-f-]{36}))?)(?:\?[^#]*)?$/i.test(value)) return "/projects";
  return value;
}

export function loginHref(path: string) {
  return "/auth?" + new URLSearchParams({ next: authReturn(path) });
}

export function signupWelcomeHref(path: string) {
  return "/auth/welcome?" + new URLSearchParams({ next: authReturn(path) });
}
