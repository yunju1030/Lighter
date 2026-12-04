import type { DefaultTreeAdapterTypes as Tree } from "parse5";
import type { CopyTarget } from "./copy-suggestion";
import type { Project, SourceFile } from "./domain";
import { walk } from "./import-project";
import type { PreviewSource } from "./preview-selection";

export type CancellationFinding = { target: CopyTarget; context: string; dialogOffset: number };

const cancellation = /해지|구독\s*취소|멤버십\s*종료|cancel(?:lation)?|end\s+(?:my\s+)?(?:subscription|membership)/i;
const cancellationDone = /(?:해지|구독\s*취소|멤버십\s*종료).{0,14}(?:완료|됐|되었)|cancel(?:led|ed)|cancellation\s+(?:complete|confirmed)|(?:subscription|membership)\s+ended/i;
const leaving = /떠나|leave/i;
const benefits = /혜택|할인|적립|benefits?|perks?|rewards?/i;
const forfeiture = /포기|잃|상실|놓치|더\s*이상.{0,25}(?:없|않|못)|give\s+up|lose|forfeit|miss\s+out/i;
const attribute = (node: Tree.Element, name: string) => node.attrs.find((attr) => attr.name === name)?.value;
const label = (node: Tree.Node) => Array.from(walk(node))
  .flatMap((part) => "value" in part ? [part.value] : []).join(" ").replace(/\s+/g, " ").trim();

export function markCancellationFindings(
  document: Tree.Document, project: Project, file: SourceFile, sources: Record<number, PreviewSource>,
) {
  const findings: Record<number, CancellationFinding> = {};
  const page = project.pages.find(({ entryFileId }) => entryFileId === file.id);
  const screen = page && project.screens.find(({ pageId }) => pageId === page.id);
  if (!page || !screen) return findings;
  const titles = new Map(project.files.map((item) => [
    item.path, project.pages.find(({ entryFileId }) => entryFileId === item.id)?.title ?? "",
  ]));
  for (const dialog of walk(document)) {
    if (!("tagName" in dialog) || dialog.tagName !== "dialog") continue;
    const dialogOffset = dialog.sourceCodeLocation?.startOffset;
    if (dialogOffset === undefined) continue;
    dialog.attrs.push({ name: "data-lighter-dialog", value: String(dialogOffset) });
    const description = label(dialog);
    if (!cancellation.test(description) && !(leaving.test(description) && benefits.test(description) && forfeiture.test(description))) continue;
    for (const node of walk(dialog)) {
      if (!("tagName" in node) || node.tagName !== "a") continue;
      const path = attribute(node, "data-lighter-page");
      const sourceId = attribute(node, "data-lighter-source");
      const source = sourceId === undefined ? undefined : sources[Number(sourceId)];
      if (!path || !source || !benefits.test(source.text) || !forfeiture.test(source.text)) continue;
      // This link metadata was resolved by the existing static preview compiler.
      const destination = titles.get((JSON.parse(path) as { path: string }).path);
      if (!destination || !cancellationDone.test(destination)) continue;
      const id = source.location.start;
      node.attrs.push({ name: "data-lighter-finding", value: String(id) });
      findings[id] = {
        dialogOffset,
        target: {
          projectId: project.id, pageId: page.id, screenId: screen.id, elementId: id,
          fileId: file.id, versionId: file.workingVersionId, location: source.location, before: source.text,
        },
        context: `연결 페이지 제목: ${destination.slice(0, 120)}. 확인 모달: ${description.slice(0, 390)}`,
      };
      if (Object.keys(findings).length >= 20) return findings;
    }
  }
  return findings;
}
