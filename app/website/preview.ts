import { defaultTreeAdapter as tree, parseFragment, serialize } from "parse5";
import { resolveFlowPage } from "./flow.ts";
import type { SiteBundle } from "./archive.ts";
import { attr, elements, htmlElement, parseMarkup, type Element, type Finding } from "./inspection.ts";

const formats: Record<string, string> = {
  avif: "image/avif", bmp: "image/bmp", gif: "image/gif", ico: "image/x-icon",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", svg: "image/svg+xml", webp: "image/webp",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};

const activeElements = new Set([
  "base", "script", "iframe", "frame", "frameset", "object", "embed", "portal",
  "template", "noscript", "foreignObject", "animate", "animateMotion", "animateTransform", "set",
]);
const strippedAttributes = new Set([
  "href", "src", "srcset", "imagesrcset", "imagesizes", "poster", "background", "ping", "target", "download",
  "action", "formaction", "autofocus", "autoplay", "data-lighter-current", "attributionsrc", "srcdoc",
]);
const maxResourceCharacters = 32 * 1024 * 1024;

function resolvePath(reference: string, relativeTo: string, root: string) {
  const clean = reference.trim().split(/[?#]/, 1)[0];
  if (!clean || /^([a-z][\w+.-]*:|\/\/)/i.test(clean) || clean.includes("\\")) return;
  try {
    const parts = clean.startsWith("/") ? root.split("/").filter(Boolean) : relativeTo.split("/").slice(0, -1);
    for (const part of clean.split("/")) {
      const decoded = decodeURIComponent(part);
      if (!decoded || decoded === ".") continue;
      if (decoded.includes("/") || decoded.includes("\\")) return;
      if (decoded === "..") {
        if (!parts.length) return;
        parts.pop();
      } else parts.push(decoded);
    }
    return parts.join("/");
  } catch {
    return;
  }
}

function dataUrl(bytes: Uint8Array, mime: string) {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  return "data:" + mime + ";base64," + btoa(chunks.join(""));
}

function previewResources(site: SiteBundle) {
  const paths = new Map(site.files.map((file) => [file.path, file.bytes]));
  const topFolder = site.pages[0].split("/")[0];
  const root = site.pages.every((page) => page.startsWith(topFolder + "/")) && site.files.every(
    ({ path }) => path.startsWith(topFolder + "/") || /^(?:__MACOSX\/|\.DS_Store$)/.test(path),
  ) ? topFolder : "";
  const assets = new Map<string, string>();
  let characters = 0;
  let omitted = false;

  function resource(reference: string, parent: string, kind: "image" | "css" | "asset", ancestry: string[] = []): string {
    if (kind !== "css" && /^data:(?:image\/(?:avif|bmp|gif|jpeg|png|svg\+xml|webp|x-icon)|font\/(?:woff2?|ttf|otf))(?:;|,)/i.test(reference)) {
      if (characters + reference.length <= maxResourceCharacters) {
        characters += reference.length;
        return reference;
      }
    }
    const path = resolvePath(reference, parent, root);
    const bytes = path ? paths.get(path) : undefined;
    if (!path || !bytes || ancestry.includes(path) || ancestry.length > 8) { omitted = true; return ""; }
    const extension = path.split(".").at(-1)?.toLowerCase() ?? "";
    let value: string | undefined;
    if (kind === "css" && extension === "css" && bytes.length < 2 * 1024 * 1024) {
      const css = rewriteCss(new TextDecoder().decode(bytes), path, [...ancestry, path]);
      value = dataUrl(new TextEncoder().encode(css), "text/css;charset=utf-8");
    } else if (kind !== "css" && formats[extension] && (kind !== "image" || formats[extension].startsWith("image/")) &&
      characters + Math.ceil(bytes.length / 3) * 4 <= maxResourceCharacters) {
      value = assets.get(path) ?? dataUrl(bytes, formats[extension]);
      assets.set(path, value);
    }
    if (!value || characters + value.length > maxResourceCharacters) { omitted = true; return ""; }
    characters += value.length;
    return value;
  }

  function rewriteCss(css: string, parent: string, ancestry: string[] = []) {
    return css.replace(
      /\/\*[\s\S]*?\*\/|(@import\s+)(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)|"([^"]*)"|'([^']*)')|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)/gi,
      (original, imported, importDouble, importSingle, importBare, importStringDouble, importStringSingle, urlDouble, urlSingle, urlBare) => {
        if (original.startsWith("/*")) return original;
        const url: string = imported ? importDouble ?? importSingle ?? importBare ?? importStringDouble ?? importStringSingle : urlDouble ?? urlSingle ?? urlBare;
        if (!imported && url.startsWith("#")) return original;
        const value = resource(url, parent, imported ? "css" : "asset", ancestry);
        return (imported ?? "") + 'url("' + (value || "data:,") + '")';
      },
    );
  }

  return { resource, rewriteCss, basePath: (path: string, page: string) => resolvePath(path.endsWith("/") ? path + "_" : path, page, root), omitted: () => omitted };
}

export function createPreview(source: string, site: SiteBundle, page: string, finding: Finding | undefined, unchecked: string[], editor?: { offsets:Map<number,string>;selected?:string;channel:string; interact?:boolean; sample?:boolean;scroll:[number,number];markers?:{id:string;target:string;summary:string;severity:string}[] }) {
  const document = parseMarkup(source);
  const nodes = elements(document);
  const resources = previewResources(site);
  const base = nodes.find((node) => htmlElement(node) && node.tagName === "base" && attr(node, "href"));
  const assetBase = base ? resources.basePath(attr(base, "href")!, page) ?? page : page;
  const patches = new Set(unchecked);
  let highlighted: Element | undefined;

  for (const node of nodes) {
    const { tagName } = node;
    if (activeElements.has(tagName) || tagName === "meta" ||
        tagName === "link" && (!htmlElement(node) || !/\bstylesheet\b/i.test(attr(node, "rel") ?? ""))) {
      tree.detachNode(node);
      continue;
    }
    const src = attr(node, "src");
    const href = attr(node, "href");
    const srcset = attr(node, "srcset");
    const poster = attr(node, "poster");
    const background = attr(node, "background");
    const imageNode = tagName === "img" || tagName === "input" && attr(node, "type")?.toLowerCase() === "image";
    const start = node.sourceCodeLocation?.startTag?.startOffset;
    node.attrs = node.attrs.filter((item) => !/^on/i.test(item.name) && !strippedAttributes.has(item.name) &&
      !item.name.startsWith("data-lighter-") && item.name !== "data-lighter-finding" && !(item.name === "checked" && patches.has("option-" + start)));

    if (editor?.interact && htmlElement(node) && tagName === "a" && href) {
      const destination = resolveFlowPage(site, page, href);
      if (destination) {
        node.attrs.push({ name: "data-lighter-page", value: destination }, { name: "href", value: "#" });
      }
    }

    if (imageNode && src) {
      const image = resources.resource(src, assetBase, "image");
      if (image) node.attrs.push({ name: "src", value: image });
    }
    if ((imageNode || tagName === "source") && srcset && !/data:/i.test(srcset)) {
      const candidates = srcset.split(",").flatMap((candidate) => {
        const [path, descriptor] = candidate.trim().split(/\s+/, 2);
        const image = path && resources.resource(path, assetBase, "image");
        return image ? [image + (descriptor && /^\d*\.?\d+[wx]$/.test(descriptor) ? " " + descriptor : "")] : [];
      });
      if (candidates.length) node.attrs.push({ name: "srcset", value: candidates.join(", ") });
    }
    if (tagName === "link" && href) {
      const css = resources.resource(href, assetBase, "css");
      if (css) {
        node.attrs = node.attrs.filter((item) => item.name !== "rel");
        node.attrs.push({ name: "rel", value: "stylesheet" }, { name: "href", value: css });
      }
    }
    if (tagName === "video" && poster || background) {
      const image = resources.resource(poster || background!, assetBase, "image");
      if (image) node.attrs.push({ name: poster ? "poster" : "background", value: image });
    }
    if (!htmlElement(node) && tagName === "use" && href?.startsWith("#")) node.attrs.push({ name: "href", value: href });
    if (tagName === "style") {
      for (const text of node.childNodes) if ("value" in text) text.value = resources.rewriteCss(text.value, assetBase).replace(/<\/style/gi, "\\3c /style");
    }
    for (const style of node.attrs.filter((item) => item.name === "style")) style.value = resources.rewriteCss(style.value, assetBase);

    const target=start===undefined?undefined:editor?.offsets.get(start);
    if(target!==undefined) node.attrs.push({name:"data-lighter-edit",value:target});
    if (finding && start === finding.offset || target!==undefined && target===editor?.selected) {
      highlighted = node;
      while (/^(option|optgroup)$/.test(highlighted.tagName) && highlighted.parentNode && "tagName" in highlighted.parentNode) {
        highlighted = highlighted.parentNode;
      }
    }
  }

  const head = nodes.find((node) => htmlElement(node) && node.tagName === "head")!;
  const body = nodes.find((node) => htmlElement(node) && node.tagName === "body")!;
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline' data:; font-src data:; script-src 'nonce-" + nonce + "'; base-uri 'none'; form-action 'none'";
  const [meta] = parseFragment('<meta http-equiv="Content-Security-Policy" content="' + policy + '">').childNodes;
  if (head.childNodes[0]) tree.insertBefore(head, meta, head.childNodes[0]);
  else tree.appendChild(head, meta);

  if (highlighted) {
    const style = highlighted.attrs.find((item) => item.name === "style");
    const outline = "outline:3px solid #c85103!important;outline-offset:3px!important;scroll-margin:24px!important;";
    if (style) style.value += ";" + outline;
    else highlighted.attrs.push({ name: "style", value: outline });
    highlighted.attrs.push({ name: "data-lighter-current", value: "" });
    const scroll = '<script nonce="' + nonce + '">addEventListener("load", () => document.querySelector("[data-lighter-current]")?.scrollIntoView({block:"center"}));</script>';
    if (!editor) tree.appendChild(body, parseFragment(scroll).childNodes[0]);
  }
  if(editor) {
    const channel=JSON.stringify(editor.channel);
    const scroll=JSON.stringify(editor.scroll.map(value=>Number.isFinite(value)?value:0));
    const markers=JSON.stringify(editor.markers??[]).replace(/</g,"\\u003c");
    const bridge='<script nonce="'+nonce+'">'+`
      const notify = (id, scroll, finding, page) => parent.postMessage({ channel: ${channel}, id, scroll, finding, page }, "*");
      const pairs = [];
      for (const marker of ${markers}) {
        const target = document.querySelector('[data-lighter-edit="' + marker.target + '"]');
        if (!target) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.lighterFinding = marker.id;
        button.setAttribute("aria-label", marker.summary);
        button.title = marker.summary;
        button.textContent = marker.severity === "comment" ? "●" : marker.severity === "red" ? "!" : "?";
        button.style.cssText = "all:initial;cursor:pointer;text-align:center;line-height:26px;position:fixed;z-index:2147483647;border:2px solid white;border-radius:50%;width:26px;height:26px;font:bold 16px/26px sans-serif;" +
          (marker.severity === "comment" ? "background:#2059a0;color:white;" : marker.severity === "red" ? "background:#a62724;color:white;" : "background:#ffdc70;color:#392b04;");
        const tip = document.createElement("span");
        tip.textContent = marker.summary;
        tip.style.cssText = "display:none;position:absolute;top:100%;right:0;width:180px;padding:6px;background:#202521;color:white;font:13px/1.4 sans-serif;pointer-events:none;";
        button.append(tip);
        const tooltip = () => { tip.style.display = button.matches(":hover,:focus-visible") ? "block" : "none"; };
        for (const event of ["mouseenter","mouseleave","focus","blur"]) button.addEventListener(event, tooltip);
        document.body.append(button);
        pairs.push({target,button});
      }
      function position() {
        for (const {target,button} of pairs) {
          const r = target.getBoundingClientRect();
          button.hidden = !r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth;
          button.style.display = button.hidden ? "none" : "block";
          button.style.top = Math.max(0,r.top + (button.dataset.lighterFinding.startsWith("comment-") ? 16 : -12))+"px";
          button.style.left = Math.max(0,Math.min(innerWidth-30,r.right-12))+"px";
        }
      }
      addEventListener("load", () => { scrollTo(...${scroll}); position(); });
      addEventListener("resize", position);
      addEventListener("scroll", event => { position(); if (event.target === document) notify(null,[scrollX,scrollY]); }, {capture:true,passive:true});
      const observer = new ResizeObserver(position);
      observer.observe(document.body);
      position();
      document.addEventListener("click",event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        const marker = event.target.closest("[data-lighter-finding]");
        if (marker) { notify(null,null,marker.dataset.lighterFinding); return; }
        if (${editor.interact === true}) {
          const link = event.target.closest("[data-lighter-page]");
          if (link) { notify(null, null, null, link.dataset.lighterPage); return; }
          if (${editor.sample === true}) {
            const dialog = document.querySelector("#cancel-dialog");
            if (dialog instanceof HTMLDialogElement) {
              if (event.target.closest("#open-cancel") && !dialog.open) dialog.showModal();
              else if (event.target.closest('form[method="dialog"] button')) dialog.close();
              position();
            }
          }
          return;
        }
        notify(event.target.closest("[data-lighter-edit]")?.getAttribute("data-lighter-edit")??null,null);
      },true);
    `+"</script>";
    tree.appendChild(body,parseFragment(bridge).childNodes[0]);
  }
  return { html: serialize(document), omitted: resources.omitted() };
}


