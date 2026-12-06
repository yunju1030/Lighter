// Preserve original line numbers so every model observation can be checked against the ZIP.
export function inspectionPageLines(source: string, requiredLines: readonly number[] = []) {
  const required = new Set(requiredLines);
  let withheld = false;
  const rows = source.split(/\r\n?|\n/).flatMap((raw, index) => {
    const text = raw.trim();
    if (!text) return [];
    if (/password|passwd|secret|api.?key|bearer|authorization|access.?token|private.?key|\.env|BEGIN [A-Z ]*PRIVATE KEY/i.test(text) ||
        /(?:[A-Za-z0-9+/=_-]{28,}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/.test(text)) {
      withheld = true;
      return [];
    }
    if (/^(?:<!doctype\b[^>]*>|<\/?(?:html|body|script|style|head|main)\b[^>]*>|<\/[^>]+>)+$/i.test(text)) return [];
    const line = index + 1;
    const priority = required.has(line) ? 0 :
      /<\s*(?:a|button|input|label|select|form|option|dialog)\b|\b(?:checked|disabled|hidden|onclick|onchange|data-\w+)\b/i.test(text) ? 1 : 2;
    return [{ line, text, priority }];
  });
  const selected = rows.sort((a, b) => a.priority - b.priority || a.line - b.line).slice(0, 24);
  return {
    lines: selected.sort((a, b) => a.line - b.line).map(({ line, text }) => ({ line, text: text.slice(0, 300) })),
    truncated: withheld || !selected.length || rows.length > selected.length || selected.some(({ text }) => text.length > 300),
  };
}
