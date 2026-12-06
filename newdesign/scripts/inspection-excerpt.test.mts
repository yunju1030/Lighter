import assert from "node:assert/strict";
import test from "node:test";
import { inspectionPageLines } from "../lib/inspection-page-lines.ts";

const utility = "border-light-outline-variant";
const opaqueValue = "abcdefghijklmnopqrstuvwx0123456789";
test("quotes original receipt text and control state beside long CSS classes", () => {
  const html = [
    `<span class="${utility}">0원</span>`,
    `<button disabled class='${utility}'>다음</button>`,
    `<details class="${utility}" open>`,
  ];
  const excerpt = inspectionPageLines(html.join("\r\n"), [1, 2, 3]);
  assert.equal(excerpt.truncated, true);
  assert.deepEqual(excerpt.lines.map(row => row.line), [1, 2, 3]);
  assert.match(excerpt.lines[0].text, /0원/);
  assert.match(excerpt.lines[1].text, /disabled/);
  assert.match(excerpt.lines[2].text, /\bopen\b/);
  for (const row of excerpt.lines) {
    assert.ok(html[row.line - 1].includes(row.text));
    assert.ok(!row.text.includes(utility));
  }
});

test("unknown values, URLs, script literals, credentials and emails still withhold the whole line", () => {
  const html = [
    `<input value="${opaqueValue}" class="${utility}" checked>`,
    `<button class="${utility}" data-value="${opaqueValue}">다음</button>`,
    `<a class="${utility}" href="/${opaqueValue}">다음</a>`,
    `<span title='class="${opaqueValue}"'>설명</span>`,
    `<p class=${opaqueValue}>내용</p>`,
    `const example = '<button class="${utility}">';`,
    `<p class="${utility}">user@example.com</p>`,
    `<input class="${utility}" name="apiKey" value="abc">`,
    `<input class="${utility}" type="password">`,
  ];
  const excerpt = inspectionPageLines(html.join("\n"));
  assert.deepEqual(excerpt.lines, []);
  assert.equal(excerpt.truncated, true);
});
