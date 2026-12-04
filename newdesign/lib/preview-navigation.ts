export type PreviewDestination = { path: string; query: string; hash: string };

export function resolveLocal(from: string, raw: string) {
  const value = raw.trim();
  if (!value || /^[a-z][a-z\d+.-]*:|^\/\/|\\/i.test(value)) return;
  try {
    const base = new URL(from.split("/").map(encodeURIComponent).join("/"), "https://preview.invalid/");
    const url = new URL(value, base);
    if (url.origin !== base.origin) return;
    const parts = url.pathname.slice(1).split("/").map((part) => decodeURIComponent(part).normalize("NFC"));
    if (parts.some((part) => /[/\\]/.test(part) || Array.from(part).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) || part === "." || part === "..")) return;
    return {
      path: parts.join("/"), query: url.search, hash: url.hash ? decodeURIComponent(url.hash.slice(1)) : "",
    };
  } catch {
    return;
  }
}

export function resolveDestination(from: string, raw: string, paths: ReadonlySet<string>): PreviewDestination | undefined {
  const resolved = resolveLocal(from, raw);
  if (!resolved) return;
  const target = resolved.path;
  const directory = target.endsWith("/") || !target ? target + "index.html" : target + "/index.html";
  const path = paths.has(target) ? target : paths.has(directory) ? directory : undefined;
  if (path !== undefined) return { ...resolved, path };
}
