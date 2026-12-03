// AI 검토 결과를 원본 HTML의 정확한 요소에 연결하고, 그 요소에 바로 적용할 수 있는 수정만 남긴다.
import { htmlTargets, editHtml, type HtmlTarget } from "./edit.ts";
import { validColor, type ElementEdit } from "../editor/edits.ts";
import type { AiFinding } from "../../server/claude-review.ts";

export type AiPlacement = { index: number; target: string; edit?: ElementEdit };

const visible = (quote: string) => quote.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const span = (t: HtmlTarget) => ({ start: t.node.sourceCodeLocation?.startOffset ?? t.loc.startOffset, end: t.node.sourceCodeLocation?.endOffset ?? t.loc.endOffset });

// quote가 원본에서 가리키는 가장 안쪽 요소를 고른다. 못 찾으면 보이는 문구가 같은 요소로 대신 찾는다.
function findTarget(source: string, targets: HtmlTarget[], quote: string) {
  const at = quote ? source.indexOf(quote) : -1;
  if (at >= 0) {
    // quote가 여는 태그로 시작하면 그 태그의 요소
    const opening = targets.find((t) => t.loc.startOffset === at);
    if (opening) return opening;
    const inside = targets.filter((t) => { const s = span(t); return s.start <= at && at < s.end; })
      .sort((a, b) => (span(a).end - span(a).start) - (span(b).end - span(b).start));
    if (inside[0]) return inside[0];
  }
  const words = visible(quote);
  if (words.length >= 2) {
    const exact = targets.find((t) => t.part && t.part.value.replace(/\s+/g, " ").trim() === words);
    if (exact) return exact;
    return targets.find((t) => t.part && words.includes(t.part.value.replace(/\s+/g, " ").trim()) && t.part.value.trim().length >= 2)
      ?? targets.find((t) => t.part && t.part.value.replace(/\s+/g, " ").includes(words));
  }
}

// 요소가 실제로 받을 수 있는 수정만 남긴다(문구는 단일 텍스트 요소, 색은 단색 텍스트, 체크 해제는 정적 기본 체크).
function usableEdit(source: string, target: HtmlTarget, fix: AiFinding["fix"]): ElementEdit | undefined {
  if (!fix) return;
  const edit: ElementEdit = {};
  if (fix.text && target.part && fix.text !== target.part.value.trim()) edit.text = fix.text;
  if (fix.fontSize && target.part) edit.fontSize = fix.fontSize;
  if (fix.color && target.color && validColor(fix.color)) edit.color = fix.color;
  if (fix.uncheck && target.unchecked) edit.unchecked = true;
  if (!Object.keys(edit).length) return;
  try { editHtml(source, { [target.id]: edit }); return edit; } catch { return; }
}

export function placeAiFindings(source: string, page: string, findings: AiFinding[]): AiPlacement[] {
  if (!findings.length) return [];
  let targets: HtmlTarget[];
  try { targets = htmlTargets(source).targets; } catch { return []; }
  return findings.flatMap((item, index) => {
    if (item.file && item.file !== page && !item.file.endsWith("/" + page) && !page.endsWith("/" + item.file)) return [];
    const target = findTarget(source, targets, item.quote);
    if (!target) return [];
    return [{ index, target: target.id, edit: usableEdit(source, target, item.fix) }];
  });
}
