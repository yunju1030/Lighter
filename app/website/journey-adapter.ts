import { fallbackJourneys } from "../../newdesign/lib/journey-analysis.ts";
import { extractCodeGraph } from "../../newdesign/lib/journey-extract.ts";
import type { FileId, FileVersion, Page, Screen, SourceFile, VersionId } from "../../newdesign/lib/domain";
import type { WebsiteWork } from "./archive";

export async function analyzeWebsiteJourney(work: WebsiteWork) {
  const fileId = (path: string): FileId => `file:${path}`;
  const versionId = (path: string): VersionId => `version:${path}:original`;
  const files: SourceFile[] = work.files.map(({ path }) => ({
    id: fileId(path), path, originalVersionId: versionId(path), workingVersionId: versionId(path),
  }));
  const versions: FileVersion[] = work.files.map(({ path }) => ({
    id: versionId(path), fileId: fileId(path), parentId: null, bytesRef: path,
  }));
  const pages: Page[] = work.pages.map(path => ({ id: `page:${path}`, title: path, entryFileId: fileId(path) }));
  const screens: Screen[] = pages.map(page => ({ id: `screen:${page.title}`, pageId: page.id, title: page.title, state: "default" }));
  const blobs = Object.fromEntries(work.files.filter(file => file.bytes.length <= 512_000)
    .map(file => [file.path, new Blob([new Uint8Array(file.bytes)])]));
  const graph = await extractCodeGraph({ files, versions, pages, screens, entryPageId: `page:${work.entry}` }, blobs);
  return { graph, journeys: fallbackJourneys(graph) };
}
