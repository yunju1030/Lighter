// Only quote contiguous source. Never send an opaque token or a line containing a known secret marker.
const privateText = /password|passwd|secret|api.?key|bearer|authorization|access.?token|private.?key|\.env|BEGIN [A-Z ]*PRIVATE KEY|[\w.+-]@[\w.-]+\.[A-Za-z]{2,}/i;
const opaque = /[A-Za-z0-9+/=_-]{28,}/;
const visibleText = /(?:^|>)[^<>]*[\p{L}\p{N}][^<>]*<\//u;
const stateAttribute = /\b(?:checked|disabled|hidden|required|open|aria-expanded|aria-checked)\b/i;

// A long class can otherwise hide e.g. the checked attribute or the receipt amount on the same line.
// Read actual quoted attributes of one opening tag. An opaque URL, script literal, data attribute,
// or unknown value outside its class still withholds the entire line.
function safeFragments(text: string): string[] {
  if (privateText.test(text)) return [];
  if (!opaque.test(text)) return [text];
  const tag = /^<[a-z][\w:-]*/i.exec(text);
  if (!tag) return [];
  const attr = /\s+([^\s"'<>\x2F=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>\x60=]+)))?/gy;
  const fragments: string[] = [];
  let start = 0;
  attr.lastIndex = tag[0].length;
  let match;
  while ((match = attr.exec(text))) {
    const value = match[2] ?? match[3];
    if (match[1].toLowerCase() !== "class" || !value || !opaque.test(value)) continue;
    fragments.push(text.slice(start, match.index));
    start = attr.lastIndex;
  }
  if (!start) return [];
  fragments.push(text.slice(start));
  if (fragments.some(fragment => opaque.test(fragment))) return [];
  return fragments.map(slice => slice.trim()).filter(slice => /[\p{L}\p{N}]/u.test(slice));
}

function evidenceWeight(fragment: string) {
  return Number(stateAttribute.test(fragment)) * 3 + Number(visibleText.test(fragment)) * 2 + Number(/^<[a-z]/i.test(fragment));
}

// Keep original line numbers and quote a contiguous slice so the canvas can verify each citation.
export function inspectionPageLines(source: string, requiredLines: readonly number[] = [], offsets: readonly number[] = []) {
  const required = new Set(requiredLines);
  const anchors = [...offsets].sort((a, b) => a - b);
  let anchor = 0;
  let withheld = false;
  const rows = [];
  let line = 0;
  for (const match of source.matchAll(/([^\r\n]*)(?:\r\n?|\n|$)/g)) {
    line++;
    const raw = match[1];
    const text = raw.trim();
    if (!text) continue;
    const fragments = safeFragments(text);
    if (fragments.length !== 1 || fragments[0] !== text) withheld = true;
    if (!fragments.length) continue;
    if (/^(?:<!doctype\b[^>]*>|<\/?(?:html|body|script|style|head|main)\b[^>]*>|<\/[^>]+>)+$/i.test(text)) continue;
    const start = match.index + raw.indexOf(text);
    while (anchor < anchors.length && anchors[anchor] < start) anchor++;
    const anchored = anchor < anchors.length && anchors[anchor] < start + text.length;
    const priority = anchored || required.has(line) ? 0 :
      /<\s*(?:a|button|input|label|select|form|option|dialog|details|summary|legend)\b/i.test(text) || /\b(?:onclick|onchange)\s*=/i.test(text) || stateAttribute.test(text) ? 1 : 2;
    const fragment = fragments.reduce((best, slice) => evidenceWeight(slice) > evidenceWeight(best) ? slice : best);
    const offset = start + text.indexOf(fragment);
    const slice = anchored ? Math.max(0, Math.min(fragment.length - 300, anchors[anchor] - offset - 40)) : 0;
    rows.push({ line, text: fragment.slice(slice, slice + 300), priority, clipped: fragment.length > 300 });
  }
  const selected = rows.sort((a, b) => a.priority - b.priority || a.line - b.line).slice(0, 24);
  return {
    lines: selected.sort((a, b) => a.line - b.line).map(({ line, text }) => ({ line, text })),
    truncated: withheld || !selected.length || rows.length > selected.length || selected.some(row => row.clipped),
  };
}
