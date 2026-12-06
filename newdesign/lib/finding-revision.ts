import { attr, elements, inspectPage, parseMarkup, type Element } from "../../app/website/inspection";
import type { SourceFile } from "./domain";
import { inspectablePath } from "./inspection-input";
import type { SavedProject } from "./import-project";
import type { PersonalFinding } from "./personal-inspection";
import { readSource, sourceLines, type ReviewEdit, type ReviewRange, type ReviewRevision } from "./review-revision";

type Proposal = { kind: "revision"; revision: ReviewRevision; regionLine: number } | Insufficient;
type Replacement = { start: number; end: number; text: string };

async function workingSource(record: SavedProject, file: SourceFile) {
  const version = record.project.versions.find((v) => v.id === file.workingVersionId && v.fileId === file.id);
  const blob = version && record.blobs[version.bytesRef];
  if (!blob || blob.size > 512_000 || !inspectablePath(file.path) || !inspectablePath(file.originalPath ?? file.path)) return;
  return readSource(blob);
}

function lineEdits(source: string, file: SourceFile, replacements: Replacement[]): ReviewEdit[] {
  const lines = sourceLines(source);
  const changed = new Map<number, string>();
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    const i = lines.findIndex((line) => replacement.start >= line.start && replacement.end <= line.end);
    if (i < 0) return [];
    const line = lines[i];
    const current = changed.get(i) ?? line.text;
    changed.set(i, current.slice(0, replacement.start - line.start) + replacement.text + current.slice(replacement.end - line.start));
  }
  return [...changed].sort(([a], [b]) => a - b).map(([i, after]) => ({
    path: file.path, fileId: file.id, versionId: file.workingVersionId,
    startLine: i + 1, endLine: i + 1, before: lines[i].text, after,
  }));
}

const won = (n: number) => new Intl.NumberFormat("ko-KR").format(n) + "원";
const money = (value: string | undefined) => value && /^\d{1,12}$/.test(value) ? Number(value) : undefined;

// Reconcile initial HTML amounts only for an unambiguous single priced option.
// Pricing attributes and the site's own change/payment handlers stay authoritative.
function initialAmounts(nodes: Element[], control: Element, label: string, html: string): Replacement[] {
  const receipts = nodes.filter((node) => attr(node, "data-base-price") !== undefined);
  const priced = nodes.filter((node) => attr(node, "data-price") !== undefined);
  if (receipts.length !== 1 || priced.length !== 1 || priced[0] !== control) return [];
  const base = money(attr(receipts[0], "data-base-price"));
  const extra = money(attr(control, "data-price"));
  const prices = [...label.matchAll(/[\d,]+\s*원/g)].map(([price]) => Number(price.replace(/[,\s원]/g, "")));
  if (base === undefined || !extra || prices.length !== 1 || prices[0] !== extra) return [];
  let checkout = control.parentNode;
  while (checkout && "tagName" in checkout && !/^(main|form)$/.test(checkout.tagName)) checkout = checkout.parentNode;
  if (!checkout || !("tagName" in checkout)) return [];
  const contents = elements(checkout);
  if (!contents.includes(receipts[0])) return [];
  const choices = contents.filter((el) => el.tagName === "select" ||
    (el.tagName === "input" && /^(checkbox|radio)$/i.test(attr(el, "type") ?? "")));
  if (choices.length !== 1 || choices[0] !== control) return [];
  const textOf = (el: Element) => el.childNodes.length === 1 && "value" in el.childNodes[0] ? el.childNodes[0].value.trim() : "";
  const outputs = elements(receipts[0]).filter((el) => el.tagName === "output");
  const rowLabel = (el: Element) => el.parentNode && "tagName" in el.parentNode
    ? el.parentNode.childNodes.flatMap((child) => "tagName" in child && child !== el && textOf(child) ? [textOf(child)] : []).join(" ") : "";
  const fees = outputs.filter((el) => textOf(el) === "+" + won(extra) && rowLabel(el).length > 1 && label.includes(rowLabel(el)));
  const totals = outputs.filter((el) => textOf(el) === won(base + extra) && /합계|결제.*금액|총액|총금액/.test(rowLabel(el)));
  const buttons = contents.filter((el) => el.tagName === "button" && textOf(el) === won(base + extra) + " 결제하기");
  if (fees.length !== 1 || totals.length !== 1 || buttons.length !== 1) return [];
  const replacements: Replacement[] = [];
  for (const [el, before, after] of [[fees[0], "+" + won(extra), won(0)], [totals[0], won(base + extra), won(base)],
    [buttons[0], won(base + extra), won(base)]] as const) {
    const loc = el.childNodes[0].sourceCodeLocation;
    if (!loc) return [];
    const offset = html.slice(loc.startOffset, loc.endOffset).indexOf(before);
    if (offset < 0) return [];
    replacements.push({ start: loc.startOffset + offset, end: loc.startOffset + offset + before.length, text: after });
  }
  return replacements;
}

type Insufficient = { kind: "insufficient"; reason: string };
const insufficient = (reason: string): Insufficient => ({ kind: "insufficient", reason });

async function citedRevision(record: SavedProject, finding: PersonalFinding,
  { file, source, anchor }: { file: SourceFile; source: string; anchor?: Element },
  signal: AbortSignal): Promise<Insufficient | { kind: "revision"; reason: string; edits: ReviewEdit[] }> {
  const evidence = finding.audit?.evidence ?? [];
  if (!evidence.length) return insufficient("현재 파일과 대조할 검사 근거가 없습니다.");
  const ranges: ReviewRange[] = [];
  for (const path of new Set(evidence.map((entry) => entry.file))) {
    const target = record.project.files.find((item) => item.path === path);
    const text = target && (target === file ? source : await workingSource(record, target));
    if (!target || text === undefined) return insufficient("검사에 인용된 파일을 현재 작업본에서 확인할 수 없습니다.");
    const lines = sourceLines(text);
    const excerpts = evidence.filter((entry) => entry.file === path).sort((a, b) => a.line - b.line);
    const spans: { first: number; last: number }[] = [];
    for (const cite of excerpts) {
      const line = lines[cite.line - 1];
      if (!line || !cite.text.trim()) return insufficient("검사에 인용된 줄을 현재 작업본에서 찾지 못했습니다.");
      const snippet = cite.text.trim().replace(/\r\n?/g, "\n");
      const extent = snippet.split("\n").length;
      const current = lines.slice(cite.line - 1, cite.line - 1 + extent).map((l) => l.text).join("\n");
      const graph = record.analysis?.graph;
      const graphSource = graph?.links.some((edge) => {
        if (edge.evidence.file !== path || edge.evidence.line !== cite.line || !edge.evidence.snippet.trim()) return false;
        const destination = graph.screens.find((s) => s.id === edge.to)?.path ?? edge.destination;
        const at = line.start + edge.evidence.column - 1;
        return cite.text === edge.trigger + " → " + destination && text.slice(at).startsWith(edge.evidence.snippet);
      });
      const surveyControl = target === file && cite.line === anchor?.sourceCodeLocation?.startLine && cite.text === "설문 진행 버튼 (초기 disabled)" &&
        anchor?.tagName === "button" && attr(anchor, "disabled") !== undefined;
      if (!current.includes(snippet) && !graphSource && !surveyControl) return insufficient("인용된 검사 근거가 현재 원문과 일치하지 않아 수정 범위를 정할 수 없습니다.");
      const first = Math.max(1, cite.line - 8);
      const last = Math.min(lines.length, cite.line + extent + 7);
      const prior = spans.at(-1);
      if (prior && first <= prior.last + 1) prior.last = Math.max(prior.last, last);
      else spans.push({ first, last });
    }
    for (const { first, last } of spans) {
      const excerpt = lines.slice(first - 1, last).map((l) => l.text);
      if (excerpt.length > 65 || excerpt.some((line) => line.length > 2200 || /password|passwd|secret|api.?key|bearer|authorization|access.?token|private.?key|\.env/i.test(line))) {
        return insufficient("검사 근거 주변에 전송할 수 없는 코드가 있어 수정안을 만들 수 없습니다.");
      }
      ranges.push({ id: ranges.length, fileId: target.id, path, versionId: target.workingVersionId, firstLine: first, lines: excerpt });
    }
  }
  if (!ranges.length || ranges.length > 8 || ranges.reduce((sum, r) => sum + r.lines.join("\n").length, 0) > 25_000) {
    return insufficient("근거 범위가 길어 현재 작업본에서 한 번에 검증할 수 없습니다.");
  }
  const response = await fetch("/api/inspection/revision?source=finding", { method: "POST",
    headers: { "Content-Type": "application/json" }, signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
    body: JSON.stringify({ observation: (finding.title + " · " + finding.fact).slice(0, 560), ranges }) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error ?? "수정안을 생성하지 못했습니다.");
  if (answer.kind === "insufficient") return insufficient(answer.reason);
  if (answer.kind !== "revision" || !Array.isArray(answer.edits) || !answer.edits.length || typeof answer.reason !== "string") throw new Error("서버의 수정안을 읽지 못했습니다.");
  return { kind: "revision", reason: answer.reason, edits: answer.edits };
}

export async function proposeFindingRevision(record: SavedProject, finding: PersonalFinding, signal: AbortSignal): Promise<Proposal> {
  const file = record.project.files.find((f) => f.path === finding.file);
  const screen = record.project.screens.find((s) => s.id === finding.screen);
  if (!file || !screen || !record.project.pages.some((p) => p.id === screen.pageId && p.entryFileId === file.id)) {
    return insufficient("발견 항목에 연결된 페이지 원문을 찾지 못했습니다.");
  }
  const source = await workingSource(record, file);
  if (source === undefined) return insufficient("현재 작업본에서 수정할 페이지 원문을 읽을 수 없습니다.");
  // Inspection and preview use Blob.text(), whose offsets exclude the UTF-8 BOM.
  // Source edits preserve the original BOM and line endings.
  const html = source.replace(/^\uFEFF/, "");
  const nodes = elements(parseMarkup(html));
  const anchor = nodes.find((el) => el.sourceCodeLocation?.startOffset === finding.offset);
  const evidence = finding.audit?.evidence ?? [];
  let regionLine = anchor?.sourceCodeLocation?.startLine ?? evidence.find((e) => e.file === file.path)?.line;
  if (!regionLine) return insufficient("수정할 요소의 위치를 확인할 수 없습니다.");
  let reason: string;
  let edits: ReviewEdit[];
  if (finding.audit?.ruleIds.includes("static:3") || finding.id.startsWith(screen.id + ":option-")) {
    const match = inspectPage(html).findings.find((item) => item.typeId === "3" && item.severity === "red" &&
      finding.id === screen.id + ":" + item.id && (finding.fact.includes(item.label) ||
        evidence.some((entry) => entry.file === file.path && entry.line === item.line && entry.text === item.label)));
    const control = match && nodes.find((el) => el.sourceCodeLocation?.startOffset === match.offset);
    if (!match?.patch || !control) return insufficient("현재 작업본에서 같은 유료 옵션의 기본 체크를 확인할 수 없습니다. 이미 해제됐거나 소스가 바뀌었는지 확인해 주세요.");
    regionLine = match.line;
    const prices = initialAmounts(nodes, control, match.label, html);
    const patch = match.patch;
    const start = /[ \t]/.test(html[patch.start - 1] ?? "") ? patch.start - 1 : patch.start;
    const bom = source.length - html.length;
    edits = lineEdits(source, file, [{ start, end: patch.end, text: "" }, ...prices].map((r) => ({ ...r, start: r.start + bom, end: r.end + bom })));
    if (!edits.length || edits.some((e) => e.after.length > 5000)) return insufficient("현재 HTML 줄을 안전한 크기의 수정안으로 나눌 수 없습니다.");
    reason = prices.length ? "유료 옵션을 직접 선택하도록 기본 체크를 해제하고, 첫 화면의 옵션 금액·합계·결제 버튼을 미선택 금액에 맞춥니다."
      : "유료 옵션을 직접 선택하도록 기본 체크를 해제합니다. 실제 결제 금액과 표시는 사이트의 가격 계산 로직에서 확인해 주세요.";
  } else {
    const answer = await citedRevision(record, finding, { file, source, anchor }, signal);
    if (answer.kind === "insufficient") return answer;
    edits = answer.edits;
    reason = answer.reason;
  }
  signal.throwIfAborted();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([record.project.id, finding.id, finding.title])));
  const itemId = "review:" + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { kind: "revision", regionLine, revision: { id: crypto.randomUUID(), projectId: record.project.id, itemId, reason, edits } };
}
