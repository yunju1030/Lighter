import test from "node:test";
import assert from "node:assert/strict";
import { placeAiFindings } from "../app/website/ai-targets.ts";
import { editHtml } from "../app/website/edit.ts";
import type { AiFinding } from "../server/claude-review.ts";

const page = `<!doctype html><html><body><main>
<h1>멤버십 해지</h1>
<button class="keep">멤버십 유지하기</button>
<a class="quiet" href="#cancel">아니요, 혜택을 포기할게요</a>
<label><input type="checkbox" checked> 선물 포장 (+3,000원)</label>
</main></body></html>`;

const finding = (quote: string, fix: AiFinding["fix"], file = "index.html"): AiFinding => ({
  typeId: "4", severity: "red", title: "t", file, quote, line: 0, column: 0, located: true,
  observation: "", impact: "", purpose: "", remedy: "alternative", proposal: "", after: "", fix,
});

test("AI 결과를 quote가 가리키는 정확한 요소에 붙이고, 그 요소가 받을 수 있는 수정만 남긴다", () => {
  const places = placeAiFindings(page, "index.html", [
    finding('<a class="quiet" href="#cancel">아니요, 혜택을 포기할게요</a>', { text: "해지 계속하기", fontSize: 16, color: "#1f2937" }),
    finding("선물 포장 (+3,000원)", { uncheck: true }),
    finding("멤버십 유지하기", { uncheck: true }),
  ]);
  assert.equal(places.length, 3);
  const [link, wrap, keep] = places;
  assert.deepEqual(link.edit, { text: "해지 계속하기", fontSize: 16, color: "#1f2937" });
  const edited = editHtml(page, { [link.target]: link.edit! }).html;
  assert.match(edited, /해지 계속하기/);
  assert.doesNotMatch(edited, /혜택을 포기할게요/);
  // 버튼에는 체크 해제를 적용할 수 없으니 수정안을 내지 않는다
  assert.equal(keep.edit, undefined);
  // 문구만 같은 label을 찾았고, 체크박스는 label이 아니라서 uncheck도 버린다
  assert.ok(wrap.target);
});

test("다른 페이지의 결과와 위치를 못 찾는 결과는 붙이지 않는다", () => {
  const places = placeAiFindings(page, "index.html", [
    finding("멤버십 유지하기", null, "other.html"),
    finding("이 문구는 페이지에 없음", null),
  ]);
  assert.equal(places.length, 0);
});
