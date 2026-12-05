import { parse, parseFragment, serialize, type DefaultTreeAdapterTypes as Tree } from "parse5";
import valueParser from "postcss-value-parser";
import { privatePath, walk, type SavedProject } from "./import-project";
import { runPreview } from "./preview-runner";
import { resolveLocal } from "./preview-navigation";
import { literalCopy } from "./source-copy";
import { previewElementSelector, type PreviewSource } from "./preview-selection";
import { markCancellationFindings } from "./cancellation-finding";

const imageTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp",
};
const fontTypes: Record<string, string> = { woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf" };
const blockedTags = new Set(["base", "iframe", "frame", "frameset", "object", "embed", "portal", "fencedframe",
  "template", "noscript", "plaintext", "xmp", "animate", "animatetransform", "animatemotion", "set", "foreignobject", "video", "audio", "source", "track"]);
const urlAttributes = new Set(["src", "href", "srcset", "ping", "action", "formaction", "poster", "background", "data",
  "srcdoc", "attributionsrc", "manifest", "profile", "codebase", "archive", "cite", "longdesc", "usemap"]);
const escapeScript = (text: string) => text.replace(/<\/script/gi, "<\\/script");
const escapeStyle = (text: string) => text.replace(/<\/style/gi, "<\\/style");

export async function previewDocument(record: SavedProject, path: string, channel: string, engine: string,
  region?: { line?: number }) {
  const { project, blobs } = record;
  const versions = new Map(project.versions.map((version) => [version.id, version]));
  const byPath = new Map(project.files.filter((file) => !privatePath(file.originalPath ?? file.path)).map((file) => [file.path, file]));
  const pagePaths = new Set(project.pages.flatMap((page) => {
    const file = project.files.find((file) => file.id === page.entryFileId);
    return file ? [file.path] : [];
  }));
  const read = (target: string) => {
    const file = byPath.get(target);
    const version = file && versions.get(file.workingVersionId);
    if (version) dependencies.add(target);
    return version ? blobs[version.bytesRef] : undefined;
  };
  const extension = (target: string) => target.split(".").pop()?.toLowerCase() ?? "";
  const scripts: string[] = [];
  const dependencies = new Set<string>();
  const pageLinks = new Set<string>();
  let limited = false;
  const urls = new Map<string, Promise<string>>();
  function asset(from: string, value: string, types: Record<string, string>) {
    if (/^data:(?:image\/(?:png|jpeg|gif|webp|avif)|font\/(?:woff2?|ttf|otf));base64,[a-z0-9+/=\s]+$/i.test(value)) {
      return Promise.resolve(value);
    }
    const target = resolveLocal(from, value)?.path;
    const mime = target && types[extension(target)];
    const blob = target && mime && read(target);
    if (!target || !mime || !blob) {
      limited = true;
      return Promise.resolve("");
    }
    if (!urls.has(target)) urls.set(target, new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(new Blob([blob], { type: mime }));
    }));
    return urls.get(target)!;
  }

  async function css(source: string, from: string, seen: string[] = []): Promise<string> {
    if (seen.length > 8) { limited = true; return ""; }
    const imports: string[] = [];
    const raw = source.replace(/@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]*))\s*\)|"([^"]+)"|'([^']+)')\s*([^;]*);/gi,
      (_full, double, single, unquoted, quoted, apostrophe, media: string) => {
        const target = resolveLocal(from, double ?? single ?? unquoted ?? quoted ?? apostrophe)?.path;
        const index = imports.length;
        imports.push(JSON.stringify({ target, media }));
        return `/*lighter-import-${index}*/`;
      });
    const parsed = valueParser(raw);
    const tasks: Promise<void>[] = [];
    parsed.walk((node) => {
      if (node.type !== "function" || node.value.toLowerCase() !== "url") return;
      const value = node.nodes[0]?.value ?? "";
      tasks.push(asset(from, value, { ...imageTypes, ...fontTypes }).then((url) => {
        node.nodes = [{ type: "string", value: url || "data:,", quote: '"', sourceIndex: 0, sourceEndIndex: 0 }];
      }));
      return false;
    });
    await Promise.all(tasks);
    let result = parsed.toString();
    for (const [index, entry] of imports.entries()) {
      const { target, media } = JSON.parse(entry) as { target?: string; media: string };
      const blob = target && /\.css$/i.test(target) && !seen.includes(target) ? read(target) : undefined;
      if (!blob || !target) { limited = true; continue; }
      const contents = await css(await blob.text(), target, [...seen, target]);
      result = result.replace(`/*lighter-import-${index}*/`, () => media ? `@media ${media}{${contents}}` : contents);
    }
    // A relative URL we cannot rewrite must never resolve against the app.
    return result.replace(/@import\b[^;]*(?:;|$)/gi, "");
  }

  const htmlSource = await read(path)?.text() ?? "";
  const sourceFile = byPath.get(path);
  const document = parse(htmlSource, { scriptingEnabled: true, sourceCodeLocationInfo: true });
  const sources: Record<number, PreviewSource> = {};
  function text(element: Tree.Element) {
    return element.childNodes.map((node) => "value" in node ? node.value : "").join("");
  }
  function attr(element: Tree.Element, name: string) {
    return element.attrs.find((attribute) => attribute.name === name)?.value;
  }
  function makeStyle(parent: Tree.ParentNode, value: string, attrs: Tree.Element["attrs"] = []): Tree.Element {
    const node = { nodeName: "style", tagName: "style", namespaceURI: "http://www.w3.org/1999/xhtml",
      attrs, parentNode: parent, childNodes: [] } as Tree.Element;
    node.childNodes.push({ nodeName: "#text", value: escapeStyle(value), parentNode: node });
    return node;
  }
  async function clean(parent: Tree.ParentNode) {
    const safe: Tree.ChildNode[] = [];
    for (const node of parent.childNodes) {
      if (!("tagName" in node)) { safe.push(node); continue; }
      const tag = node.tagName.toLowerCase();
      if (tag === "script") {
        if (region) continue;
        const type = attr(node, "type");
        if (type === "application/json" || type === "application/ld+json") continue;
        const src = attr(node, "src");
        const target = src && resolveLocal(path, src)?.path;
        const blob = target && /\.(?:js|cjs)$/i.test(target) ? read(target) : undefined;
        if (type === "module" || (src && !blob)) limited = true;
        else if (!type || /^(?:text|application)\/javascript$/i.test(type)) scripts.push(blob ? await blob.text() : text(node));
        continue;
      }
      if (tag === "meta" || blockedTags.has(tag)) continue;
      if (tag === "link") {
        if (attr(node, "rel")?.toLowerCase() === "stylesheet") {
          const target = resolveLocal(path, attr(node, "href") ?? "")?.path;
          const blob = target && /\.css$/i.test(target) ? read(target) : undefined;
          if (blob && target) safe.push(makeStyle(parent, await css(await blob.text(), target, [target]),
            node.attrs.filter(({ name }) => name === "media")));
          else limited = true;
        }
        continue;
      }
      if (tag === "style") {
        safe.push(makeStyle(parent, await css(text(node), path), node.attrs.filter(({ name }) => name === "media")));
        continue;
      }
      const href = attr(node, "href");
      const src = attr(node, "src");
      node.attrs = node.attrs.filter(({ name, namespace }) => !namespace && !urlAttributes.has(name.toLowerCase()) &&
        !/^(?:on|data-lighter-)/i.test(name) && !["target", "download", "autofocus", "nonce"].includes(name));
      const copy = sourceFile && literalCopy(node, htmlSource, sourceFile);
      const elementOffset = node.sourceCodeLocation?.startOffset;
      if (elementOffset !== undefined) node.attrs.push({ name: "data-lighter-offset", value: String(elementOffset) });
      if (copy) {
        const start = copy.location.start;
        sources[start] = { text: copy.text, location: copy.location };
        node.attrs.push({ name: "data-lighter-source", value: String(start) });
      }
      const style = node.attrs.find(({ name }) => name === "style");
      if (style) style.value = await css(style.value, path);
      if (src && (tag === "img" || (tag === "input" && attr(node, "type") === "image"))) {
        const url = await asset(path, src, imageTypes);
        if (url) node.attrs.push({ name: "src", value: url });
      }
      if (href && (tag === "a" || tag === "area")) {
        const resolved = resolveLocal(path, href);
        const target = resolved?.path;
        const linked = target !== undefined && [target, target.endsWith("/") || !target ? target + "index.html" : target + "/index.html"].find((item) => pagePaths.has(item));
        if (href.trim().startsWith("#") || linked === path) {
          node.attrs.push({ name: "href", value: "about:srcdoc#" + encodeURIComponent(resolved?.hash ?? "") });
        }
        else if (linked) {
          pageLinks.add(linked);
          node.attrs.push({ name: "href", value: "#" }, { name: "data-lighter-page",
            value: JSON.stringify({ path: linked, hash: resolved?.hash }) });
        } else {
          node.attrs.push({ name: "href", value: "#" }, { name: "data-lighter-blocked", value: "" });
        }
      }
      await clean(node);
      safe.push(node);
    }
    parent.childNodes = safe;
  }
  await clean(document);
  const findings = !region && sourceFile ? markCancellationFindings(document, project, sourceFile, sources) : {};
  const nonce = crypto.randomUUID();
  const policy = `default-src 'none'; script-src ${region ? "'none'" : `'nonce-${nonce}'`}; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; connect-src 'none'`;
  const bootstrap = escapeScript(`(${runPreview.toString()})(${JSON.stringify(scripts).replace(/</g, "\\u003c")}, ${JSON.stringify(channel)}, ${JSON.stringify(previewElementSelector)});`);
  const html = document.childNodes.find((node): node is Tree.Element => "tagName" in node && node.tagName === "html")!;
  const head = html.childNodes.find((node): node is Tree.Element => "tagName" in node && node.tagName === "head")!;
  const body = html.childNodes.find((node): node is Tree.Element => "tagName" in node && node.tagName === "body")!;
  head.childNodes.unshift(...parseFragment(head,
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`, {}).childNodes);
  if (region) {
    const nodes = [...walk(body)].filter((node): node is Tree.Element => "tagName" in node && !["html", "body", "style"].includes(node.tagName));
    const candidates = region.line === undefined ? [] : nodes.filter((node) => {
      const location = node.sourceCodeLocation;
      return location && location.startLine <= region.line! && location.endLine >= region.line!;
    });
    let focus = candidates.reverse().find((node) => ["button", "a", "input", "select", "textarea", "label"].includes(node.tagName))
      ?? candidates[0] ?? nodes.find((node) => node.tagName === "main") ?? nodes[0];
    const parent = focus?.parentNode;
    if (parent && "tagName" in parent && !["html", "body", "main"].includes(parent.tagName) &&
        parent.sourceCodeLocation && parent.sourceCodeLocation.endLine - parent.sourceCodeLocation.startLine < 36) focus = parent;
    if (!focus) throw new Error("Review region unavailable");
    for (let node: Tree.Element = focus; node.parentNode && node !== body;) {
      const parent = node.parentNode;
      parent.childNodes = parent.childNodes.filter((child) => child === node || ("tagName" in child && child.tagName === "style"));
      if (!("tagName" in parent)) break;
      if (parent !== focus) parent.attrs.push({ name: "data-lighter-crop-wrapper", value: "" });
      node = parent;
    }
    head.childNodes.push(makeStyle(head, `
      [data-lighter-crop-wrapper] { min-height: 0 !important; height: auto !important; margin-block: 0 !important; padding-block: 0 !important; }
      body[data-lighter-crop-wrapper] { padding: 10px !important; }
    `));
  } else {
    body.childNodes.push(...parseFragment(body,
      `<script nonce="${nonce}">${escapeScript(engine)}</script><script nonce="${nonce}">${bootstrap}</script>`, {}).childNodes);
  }
  return { markup: serialize(document), limited, pageLinks: [...pageLinks], sources, findings, dependencies: [...dependencies] };
}
