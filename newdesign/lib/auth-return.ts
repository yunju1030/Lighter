export type LoginMethods = { email: boolean; google: boolean };

export function authReturn(value: unknown) {
  if (typeof value !== "string" || value.length > 500 || /[\\\u0000-\u0020]/.test(value)) return "/start";
  if (!/^\/(?:start|personal|projects\/[\da-f-]{36}|teams(?:\/(?:new|join|[\da-f-]{36}))?)(?:\?[^#]*)?$/i.test(value)) return "/start";
  return value;
}

export function loginHref(path: string) {
  return "/auth?" + new URLSearchParams({ next: authReturn(path) });
}

export function signupWelcomeHref(path: string) {
  return "/auth/welcome?" + new URLSearchParams({ next: authReturn(path) });
}
