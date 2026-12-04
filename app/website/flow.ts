import type { SiteBundle } from "./archive.ts";

export function resolveFlowPage(site: SiteBundle, page: string, href: string) {
  const path = href.trim().split(/[?#]/, 1)[0];
  if (!path || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)) return;
  const commonFolder = site.pages[0]?.split("/")[0];
  const root = commonFolder && site.pages.every(item => item.startsWith(commonFolder + "/")) ? commonFolder : "";
  const parts = path.startsWith("/") ? (root ? [root] : []) : page.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    let value: string;
    try { value = decodeURIComponent(part); } catch { return; }
    if (!value || value === ".") continue;
    if (/[\\/\x00-\x1f]/.test(value)) return;
    if (value === "..") {
      if (parts.length <= (root ? 1 : 0)) return;
      parts.pop();
    } else parts.push(value);
  }
  const target = parts.join("/");
  return [target, target + "/index.html", target + "/index.htm"].find(item => site.pages.includes(item));
}
