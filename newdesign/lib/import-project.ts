import { BlobReader, ZipReader } from "@zip.js/zip.js";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import type { JourneyAnalysis } from "./journey-analysis";
import type { ReviewHistoryEvent } from "./review-history";
import type { FlowInspectionResult } from "./inspection-result";
import type { Page, Project, Screen, ScreenId, SourceFile } from "./domain";
import { figmaReviewFile, parseFigmaReview } from "./figma-review";

export const zipLimit = 20 * 1024 * 1024;
export const expandedLimit = 80 * 1024 * 1024;
const entryLimit = 1000;

export type CanvasPoint = { x: number; y: number };
export type CanvasViewport = CanvasPoint & { zoom: number };
export type CanvasView = {
  framePositions?: Partial<Record<ScreenId, CanvasPoint>>;
  viewport?: CanvasViewport;
  journeyIndex?: number | null | "summary";
};

export type SavedProject = {
  project: Project;
  blobs: Record<string, Blob>;
  lastScreen: Screen["id"];
  openedAt: number;
  directories?: string[];
  openScreenIds?: Screen["id"][];
  canvasView?: CanvasView;
  analysis?: JourneyAnalysis;
  pendingReviewHistory?: ReviewHistoryEvent[];
  flowInspections?: Partial<Record<number, FlowInspectionResult>>;
  personalInspections?: Partial<Record<number, import("./personal-inspection").PersonalResult>>;
  personalImportReview?: import("./personal-inspection").PersonalImportReview;
  workingImportReview?: { source: string; review: import("./personal-inspection").PersonalImportReview };
};

type Node = DefaultTreeAdapterTypes.Node;
export function* walk(node: Node): Generator<Node> {
  yield node;
  if ("childNodes" in node) for (const child of node.childNodes) yield* walk(child);
}

export function hasControl(value: string) {
  return Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
}

function safePath(name: string) {
  const path = name.replace(/\/$/, "").normalize("NFC");
  if (path.length > 1024 || /[\\:]/.test(path) || hasControl(path) ||
      path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("ZIP에 안전하지 않은 경로가 있습니다. 폴더 구조를 확인하고 다시 압축해 주세요.");
  }
  return path;
}

export function privatePath(path: string) {
  return path.split("/").some((part) => /^\.|^(?:node_modules|__MACOSX|secrets?|credentials?|config|settings)(?:$|[._-])|\.(?:pem|key|pfx|p12|env|ini|toml|ya?ml|conf|config)$/i.test(part));
}

async function unzip(file: Blob) {
  const reader = new ZipReader(new BlobReader(file), { strictness: "strict", checkSignature: true, checkOverlappingEntry: true });
  const entries = new Map<string, boolean>();
  const files = new Map<string, Blob>();
  const directories: string[] = [];
  let bytes = 0;
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      if (entries.size >= entryLimit) throw new Error("ZIP 항목이 1,000개를 초과합니다. 파일 수를 줄여 주세요.");
      const path = safePath(entry.filename);
      const key = path.toLowerCase();
      if (entries.has(key)) throw new Error("ZIP에 중복 경로가 있습니다. 이름을 정리한 뒤 다시 압축해 주세요.");
      entries.set(key, entry.directory);
      const kind = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (entry.symlink || (kind && kind !== 0o100000 && kind !== 0o040000)) {
        throw new Error("ZIP에 심볼릭 링크 또는 특수 파일이 있습니다. 일반 파일로 다시 압축해 주세요.");
      }
      if (entry.directory) {
        directories.push(path);
        continue;
      }
      if (entry.encrypted) throw new Error("암호가 설정된 ZIP입니다. 암호 없이 다시 압축해 주세요.");
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0 ||
          entry.uncompressedSize > expandedLimit - bytes) {
        throw new Error("압축을 풀면 80 MB를 초과합니다. 프로젝트 크기를 줄여 주세요.");
      }
      let size = 0;
      const chunks: ArrayBuffer[] = [];
      await entry.getData(new WritableStream<Uint8Array>({
        write(chunk) {
          size += chunk.byteLength;
          if (size > entry.uncompressedSize || bytes + size > expandedLimit) {
            throw new Error("ZIP의 압축 해제 크기가 올바르지 않습니다. ZIP을 다시 만들어 주세요.");
          }
          chunks.push(Uint8Array.from(chunk).buffer);
        },
      }));
      if (size !== entry.uncompressedSize) throw new Error("ZIP의 파일 크기가 일치하지 않습니다. ZIP을 다시 만들어 주세요.");
      bytes += size;
      files.set(path, new Blob(chunks));
    }
    for (const path of entries.keys()) {
      const parts = path.split("/");
      while (parts.length > 1) {
        parts.pop();
        if (entries.get(parts.join("/")) === false) {
          throw new Error("파일과 폴더 경로가 충돌합니다. 이름을 정리한 뒤 다시 압축해 주세요.");
        }
      }
    }
    return { files, directories };
  } finally {
    await reader.close();
  }
}

export async function readProject(file: File, status: (text: string) => void) {
  if (!/\.zip$/i.test(file.name)) throw new Error("정적 HTML·CSS·JS 파일을 ZIP으로 압축해 다시 선택해 주세요.");
  if (!file.size || file.size > zipLimit) throw new Error("내용이 있는 20 MB 이하 ZIP을 선택해 주세요.");
  status("ZIP 검증 및 압축 해제 중");
  let contents: Awaited<ReturnType<typeof unzip>>;
  try {
    contents = await unzip(file);
  } catch (error) {
    if (error instanceof Error && /[가-힣]/.test(error.message)) throw error;
    throw new Error("ZIP이 손상되었거나 읽을 수 없습니다. ZIP을 다시 만들어 선택해 주세요.", { cause: error });
  }
  status("HTML 페이지 확인 중");
  const { files: archive, directories } = contents;
  const publishable = [...archive.keys()].filter((path) => !privatePath(path));
  // Strip an archive wrapper above the site so root-relative links work with folder ZIPs.
  let prefix = "";
  const visible = publishable.filter((path) => !/^readme(?:\.|$)/i.test(path));
  const html = visible.filter((path) => /\.html?$/i.test(path));
  if (!html.length) throw new Error("실행할 HTML이 없습니다. 빌드한 정적 사이트 폴더를 ZIP으로 가져와 주세요.");
  const common = visible.map((path) => path.split("/").slice(0, -1));
  for (let index = 0; common[0]?.[index] && common.every((path) => path[index] === common[0][index]); index++) {
    prefix += common[0][index] + "/";
  }
  const blobs: Record<string, Blob> = {};
  const versions: Project["versions"] = [];
  const files: SourceFile[] = [...archive].map(([original, blob], index) => {
    const id = `file:${index}` as const;
    const originalVersionId = `version:${index}:original` as const;
    const workingVersionId = `version:${index}:working` as const;
    const bytesRef = `blob:${index}`;
    blobs[bytesRef] = blob;
    versions.push({ id: originalVersionId, fileId: id, parentId: null, bytesRef },
      { id: workingVersionId, fileId: id, parentId: originalVersionId, bytesRef });
    return { id, path: original.startsWith(prefix) ? original.slice(prefix.length) : original, originalPath: original, originalVersionId, workingVersionId };
  });
  const fileByOriginal = new Map([...archive.keys()].map((path, index) => [path, { file: files[index], index }]));
  const pages: Page[] = [];
  for (const original of html) {
    const { file: entry, index } = fileByOriginal.get(original)!;
    const source = await archive.get(original)!.text();
    const tree = parse(source);
    const title = [...walk(tree)].find((node) => "tagName" in node && node.tagName === "title");
    const label = title && "childNodes" in title ? title.childNodes.map((node) => "value" in node ? node.value : "").join("").trim() : "";
    const body = [...walk(tree)].find((node) => "tagName" in node && node.tagName === "body");
    if (!body || !("childNodes" in body) || !body.childNodes.some((node) =>
      ("tagName" in node && !["script", "style", "template", "meta", "link"].includes(node.tagName)) ||
      ("value" in node && node.value.trim()))) continue;
    const needsBuild = [...walk(tree)].some((node) => "tagName" in node && node.tagName === "script" &&
      node.attrs.some(({ name, value }) => name === "src" && /\.(?:jsx|tsx|ts)(?:[?#]|$)/i.test(value)));
    if (needsBuild) continue;
    pages.push({ id: `page:${index}`, title: label.slice(0, 160) || entry.path, entryFileId: entry.id });
  }
  if (!pages.length) throw new Error("빌드 없이 열 수 있는 HTML이 없습니다. 정적 사이트 출력물을 ZIP으로 가져와 주세요.");
  const rootIndex = pages.find((page) => /^index\.html?$/i.test(files.find(({ id }) => id === page.entryFileId)!.path));
  const entry = rootIndex ?? (pages.length === 1 ? pages[0] : undefined);
  const screens: Screen[] = pages.map((page) => ({
    id: `screen:${page.id.slice(5)}`, pageId: page.id, title: page.title, state: "default",
  }));
  const project: Project = {
    id: `project:${crypto.randomUUID()}`, name: file.name.replace(/\.zip$/i, "") || "웹 프로젝트",
    origin: "upload", runtime: "static-web", entryPageId: pages[0].id, files, versions,
    pages, screens, transitions: [], elements: [], findings: [], history: [],
  };
  const figma = archive.get(figmaReviewFile);
  if (figma && figma.size <= 256_000 && pages.length === 1 && archive.has("figma-frame.png")) {
    const review = await figma.text().then((value) => parseFigmaReview(JSON.parse(value))).catch(() => undefined);
    if (review) project.figma = review;
  }
  return { project, blobs, entry, directories };
}
