import { unzipSync, zipSync } from "fflate";

export type SiteFile = { path: string; bytes: Uint8Array };
export type SiteBundle = { name: string; files: SiteFile[]; pages: string[] };
export type AppliedChanges = Record<string, string[]>;
export type WebsiteWork = SiteBundle & {
  id: string;
  projectId: string;
  entry: string;
  applied: AppliedChanges;
  created: string;
};
export type WebsiteSummary = Pick<WebsiteWork, "id" | "name" | "entry" | "created">;

const megabyte = 1024 * 1024;
const maxCompressed = 20 * megabyte;
const maxExpanded = 45 * megabyte;
const maxPage = 2 * megabyte;
const htmlPath = /\.html?$/i;

function validPath(path: string) {
  return path.replace(/\/$/, "").split("/").every(
    (part) => Boolean(part) && !/[. ]$/.test(part) && !/[\\:\x00-\x1F]/.test(part) && part !== "__proto__",
  );
}

export async function openSite(file: Pick<File, "name" | "size" | "arrayBuffer">): Promise<SiteBundle> {
  if (!htmlPath.test(file.name) && !/\.zip$/i.test(file.name)) throw new Error("HTML(.html, .htm) 또는 ZIP 파일을 선택해 주세요.");
  if (file.size > maxCompressed) throw new Error("20MB 이하의 HTML 또는 ZIP 파일을 선택해 주세요.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let files: SiteFile[];
  if (htmlPath.test(file.name)) {
    if (!validPath(file.name)) throw new Error("파일 이름에 지원하지 않는 문자가 있어요.");
    files = [{ path: file.name, bytes }];
  } else {
    const paths = new Map<string, number>();
    let total = 0;
    let compressed = 0;
    let failure = "";
    try {
      const extracted = unzipSync(bytes, { filter(item) {
        const { name, originalSize } = item;
        if (!validPath(name) || paths.has(name)) failure = "ZIP에 올바르지 않거나 중복된 파일 경로가 있어요.";
        total += originalSize;
        compressed += item.size;
        if (compressed > bytes.length || item.compression === 0 && originalSize !== item.size) failure = "ZIP 항목 크기가 올바르지 않아요.";
        if (paths.size >= 1000 || total > maxExpanded) failure = "ZIP은 파일 1,000개와 압축을 푼 크기 45MB까지 지원해요.";
        if (failure) throw new Error(failure);
        paths.set(name, originalSize);
        return true;
      } });
      files = [...paths].map(([path, size]) => {
        const entry = extracted[path];
        if (!entry || entry.byteLength !== size) throw new Error("ZIP 항목 크기가 일치하지 않습니다.");
        return { path, bytes: entry };
      });
    } catch {
      throw new Error(failure || "ZIP을 읽을 수 없어요. 일반 ZIP 형식으로 다시 압축해 주세요.");
    }
  }

  const pages = files.map(({ path }) => path).filter((path) => htmlPath.test(path) && !/(^|\/)__MACOSX\//.test(path));
  pages.sort((a, b) => {
    const index = (path: string) => /(^|\/)index\.html?$/i.test(path) ? 0 : 1;
    return index(a) - index(b) || a.split("/").length - b.split("/").length || a.localeCompare(b);
  });
  if (!pages.length) {
    throw new Error("ZIP에 실행할 HTML이 없어요. 프레임워크 소스는 정적 빌드 결과를 압축하거나 이미지 검사로 화면을 제출해 주세요.");
  }
  return { name: file.name, files, pages };
}

export function readPage(site: SiteBundle, path: string) {
  const file = site.files.find((item) => item.path === path);
  if (!file || !site.pages.includes(path)) throw new Error("선택한 HTML 파일을 찾을 수 없어요.");
  if (file.bytes.byteLength > maxPage) throw new Error("HTML 한 페이지는 2MB까지 검사할 수 있어요.");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.bytes);
  } catch {
    throw new Error("HTML의 문자 인코딩을 UTF-8로 저장한 뒤 다시 올리거나 이미지 검사로 이동해 주세요.");
  }
}

export function writeZip(files: SiteFile[]) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  for (const { path, bytes } of files) entries[path] = bytes;
  // Stored entries avoid recompressing images and keep large downloads responsive.
  return new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], { type: "application/zip" });
}

export function downloadZip(zip: Blob, name: string) {
  const url = URL.createObjectURL(zip);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function workHref(projectId: string, workId: string) {
  return "/projects/" + encodeURIComponent(projectId) + "/website/" + encodeURIComponent(workId);
}
