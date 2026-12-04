import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Finding, Page, Project, Screen, SourceFile, TargetElement } from "../domain";

const fixtureDirectory = "public/samples/studio-pass";
const paths = [
  "index.html", "manage.html", "complete.html", "assets/site.css", "assets/site.js", "assets/mark.svg",
];

const pages: Page[] = [
  { id: "page:account", title: "내 멤버십", entryFileId: "file:index.html" },
  { id: "page:manage", title: "멤버십 관리", entryFileId: "file:manage.html" },
  { id: "page:complete", title: "해지 완료", entryFileId: "file:complete.html" },
];

const screens: Screen[] = [
  { id: "screen:account", pageId: "page:account", title: "내 멤버십", state: "default" },
  { id: "screen:manage", pageId: "page:manage", title: "멤버십 관리", state: "default" },
  { id: "screen:confirm", pageId: "page:manage", title: "해지 확인", state: "modal" },
  { id: "screen:complete", pageId: "page:complete", title: "해지 완료", state: "complete" },
];

const targets = [
  { id: "element:manage", screenId: "screen:account", selector: "#manage", text: "멤버십 관리" },
  { id: "element:open", screenId: "screen:manage", selector: "#open-cancel", text: "다른 옵션 살펴보기" },
  { id: "element:confirm", screenId: "screen:confirm", selector: "#confirm-cancel", text: "아니요, 혜택을 포기할게요" },
] satisfies Omit<TargetElement, "source">[];

const findings: Finding[] = [
  {
    id: "finding:unclear-label", elementId: "element:open", severity: "medium",
    title: "해지 진입점이 모호함", category: "모호한 문구",
    rationale: "‘다른 옵션 살펴보기’만으로는 멤버십 해지로 이어지는 버튼인지 예측하기 어려울 수 있습니다.",
  },
  {
    id: "finding:confirmshaming", elementId: "element:confirm", severity: "high",
    title: "해지 선택에 죄책감을 유도", category: "감정적 압박",
    rationale: "해지를 ‘혜택을 포기’하는 선택으로 표현하면 사용자가 의사를 확정하는 데 심리적 부담을 느낄 수 있습니다.",
  },
];

export async function loadStudioPass(): Promise<Project> {
  const files = paths.map((path): SourceFile => ({
    id: `file:${path}`, path,
    originalVersionId: `version:${path}:original`,
    workingVersionId: `version:${path}:original`,
  }));
  const htmlFiles = await Promise.all(pages.map(async (page) => {
    const file = files.find(({ id }) => id === page.entryFileId)!;
    return [page.id, { file, html: await readFile(join(process.cwd(), fixtureDirectory, file.path), "utf8") }] as const;
  }));
  const documents = new Map(htmlFiles);

  const elements = targets.map((target): TargetElement => {
    const screen = screens.find(({ id }) => id === target.screenId)!;
    const { file, html } = documents.get(screen.pageId)!;
    const marker = `id="${target.selector.slice(1)}"`;
    const attribute = html.indexOf(marker);
    const tagEnd = html.indexOf(">", attribute);
    const start = tagEnd + 1;
    const end = start + target.text.length;
    if (attribute < 0 || tagEnd < 0 || html.indexOf(marker, attribute + marker.length) !== -1 ||
        html.slice(start, end) !== target.text || !html.startsWith("</", end)) {
      throw new Error(`Invalid Studio Pass fixture anchor: ${target.selector}`);
    }
    const lines = html.slice(0, start).split("\n");
    return {
      ...target,
      source: {
        fileId: file.id, versionId: file.originalVersionId, start, end,
        line: lines.length, column: lines[lines.length - 1].length + 1,
      },
    };
  });

  return {
    id: "project:studio-pass", name: "Studio Pass", origin: "fixture", runtime: "static-web",
    entryPageId: "page:account", pages, screens, elements, files, findings, history: [],
    versions: files.map((file) => ({
      id: file.originalVersionId, fileId: file.id, parentId: null,
      bytesRef: `${fixtureDirectory}/${file.path}`,
    })),
    transitions: [
      { id: "manage", from: "screen:account", to: "screen:manage", triggerElementId: "element:manage", label: "관리" },
      { id: "open", from: "screen:manage", to: "screen:confirm", triggerElementId: "element:open", label: "옵션" },
      { id: "confirm", from: "screen:confirm", to: "screen:complete", triggerElementId: "element:confirm", label: "해지" },
    ],
  };
}
