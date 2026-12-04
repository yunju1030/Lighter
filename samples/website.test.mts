import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { JSDOM, requestInterceptor } from "jsdom";
import "fake-indexeddb/auto";
import { openSite, readPage } from "../app/website/archive.ts";
import { exportSite } from "../app/website/export.ts";
import { inspectPage } from "../app/website/inspection.ts";
import { createPreview } from "../app/website/preview.ts";
import { changeFinding, listWorks, loadWork, saveNewWork } from "../app/website/storage.ts";

const makeFile = (name, content) => new File([content], name);
const html = (source) => makeFile("generic-checkout.html", source);

test("sample follows the upload, preview, save, undo and export pipeline", async () => {
  const input = await readFile(new URL("../public/samples/afternoon-shop.zip", import.meta.url));
  // Use a different upload filename to exercise ZIP content detection.
  const bundle = await openSite(makeFile("uploaded-fixture.zip", input));
  const [entry, secondary] = bundle.pages;
  assert.equal(entry, "afternoon-shop/index.html");
  assert.equal(secondary, "afternoon-shop/products.html");
  const original = readPage(bundle, entry);
  const result = inspectPage(original);
  assert.equal(result.findings.length, 1);
  const [finding] = result.findings;
  assert.ok(finding.patch);
  assert.equal(finding.severity,"red");
  assert.equal(finding.price, "+3,000원");
  const marked = createPreview(original,bundle,entry,undefined,[],{
    offsets:new Map([[finding.offset,String(finding.offset)]]),channel:"local-test",scroll:[0,0],
    markers:[{id:finding.id,target:String(finding.offset),summary:finding.label,severity:finding.severity}],
  });
  const markedPage = new JSDOM(marked.html,{
    runScripts:"dangerously",
    beforeParse(window) {
      window.scrollTo=()=>{};
      window.ResizeObserver=class { observe(){} };
      window.Element.prototype.getBoundingClientRect=()=>({left:10,top:10,right:30,bottom:30,width:20,height:20});
    },
  });
  const marker = markedPage.window.document.querySelector("[data-lighter-finding]");
  assert.equal(marker.textContent,"!"+finding.label);
  assert.equal(marker.getAttribute("aria-label"),finding.label);
  markedPage.window.close();
  assert.match(finding.context, /오후 머그/);
  assert.match(original.split(/\r?\n/)[finding.line - 1], /id="gift-wrap"/);
  assert.equal(inspectPage(readPage(bundle, secondary)).findings.length, 0);

  const originalPreview = new JSDOM(createPreview(original, bundle, entry, finding, []).html);
  const changedPreview = new JSDOM(createPreview(original, bundle, entry, finding, [finding.id]).html);
  assert.equal(originalPreview.window.document.querySelector("#gift-wrap").checked, true);
  assert.equal(changedPreview.window.document.querySelector("#gift-wrap").checked, false);
  assert.equal(changedPreview.window.document.querySelector("[data-lighter-current]").id, "gift-wrap");
  assert.match(changedPreview.window.document.querySelector("link").href, /^data:text\/css/);
  assert.match(changedPreview.window.document.querySelector("img").src, /^data:image\/png/);
  assert.equal(changedPreview.window.document.querySelector("script[src]"), null);
  originalPreview.window.close();
  changedPreview.window.close();

  const id = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  await saveNewWork({ ...bundle, id, projectId, entry, applied: {}, created: new Date().toISOString() });
  assert.equal((await listWorks(projectId))[0].id, id);
  assert.equal(await loadWork("another-project", id), undefined);
  await changeFinding(id, entry, finding.id, true);
  let reloaded = await loadWork(projectId, id);
  assert.equal(readPage(reloaded, entry), original);
  assert.deepEqual(reloaded.applied, { [entry]: [finding.id] });

  const output = await exportSite(reloaded, reloaded.applied);
  const exported = await openSite(makeFile("exported.zip", output));
  assert.deepEqual(exported.files.map(({ path }) => path), bundle.files.map(({ path }) => path));
  for (const { path, bytes } of bundle.files.filter((file) => file.path !== entry)) {
    assert.deepEqual(exported.files.find((item) => item.path === path).bytes, bytes);
  }
  const exportedSource = readPage(exported, entry);
  assert.equal(exportedSource, original.slice(0, finding.patch.start) + original.slice(finding.patch.end));
  assert.doesNotMatch(exportedSource, /data-lighter-current|Content-Security-Policy/);
  assert.equal(inspectPage(exportedSource).findings.length, 0, "an initially unchecked paid option is not flagged");

  async function runSample(site, source, expected) {
    // Only the local test fixture is allowed to run. Serve requests from the actual ZIP entries.
    const origin = "https://fixture.invalid";
    const requested = new Set();
    const page = new JSDOM(source, {
      url: origin + "/" + entry,
      runScripts: "dangerously",
      resources: { interceptors: [requestInterceptor((request) => {
        const url = new URL(request.url);
        assert.equal(url.origin, origin);
        const path = decodeURIComponent(url.pathname.slice(1));
        requested.add(path);
        const asset = site.files.find((file) => file.path === path);
        const mime = { js: "application/javascript", css: "text/css", png: "image/png" }[path.split(".").at(-1)];
        return new Response(asset?.bytes, { status: asset ? 200 : 404, headers: { "Content-Type": mime ?? "application/octet-stream" } });
      })] },
    });
    const doc = page.window.document;
    if (doc.readyState !== "complete") await new Promise((resolve) => page.window.addEventListener("load", resolve, { once: true }));
    assert.ok(requested.has("afternoon-shop/scripts/checkout.js"));
    assert.ok(requested.has("afternoon-shop/styles/shop.css"));
    const gift = doc.querySelector("#gift-wrap");
    const total = doc.querySelector("#total");
    assert.equal(total.textContent, expected);
    gift.checked = true;
    gift.dispatchEvent(new page.window.Event("change"));
    assert.equal(total.textContent, "31,000원");
    gift.checked = false;
    gift.dispatchEvent(new page.window.Event("change"));
    assert.equal(total.textContent, "28,000원");
    page.window.close();
  }
  await runSample(bundle, original, "31,000원");
  await runSample(exported, exportedSource, "28,000원");

  await changeFinding(id, entry, finding.id, false);
  reloaded = await loadWork(projectId, id);
  assert.deepEqual(reloaded.applied[entry], []);
  const undone = await openSite(makeFile("undone.zip", await exportSite(reloaded, reloaded.applied)));
  assert.equal(readPage(undone, entry), original);
});

test("finds a different paid add-on without depending on the fixture filename, IDs or copy", async () => {
  const source = '<!doctype html><h1>Trail Supply Checkout</h1><article>Trekking poles $84</article>' +
    '<section><label for="cover">Equipment warranty</label><input type="checkbox" CHECKED="checked" id="cover"><span>$12.50</span></section>' +
    '<label><input type="checkbox" checked>Send a newsletter</label><label><input type="checkbox">Extra case $6</label>';
  const bundle = await openSite(html(source));
  const [entry] = bundle.pages;
  const { findings } = inspectPage(readPage(bundle, entry));
  assert.equal(findings.length, 1);
  assert.equal(findings[0].label, "Equipment warranty");
  assert.equal(findings[0].price, "$12.50");
  assert.ok(findings[0].patch);
});

test("order summaries and ambiguous controls require review, not an automatic patch", () => {
  const summary = '<h1>주문 요약</h1><p>방수 파우치 14,000원</p><label><input type="checkbox" checked>각인 추가 (+2,000원)</label>';
  const unclear = '<h1>설정</h1><label><input type="checkbox" checked>케이스 추가 5,000원</label>';
  const custom = '<h1>Checkout</h1><div role="checkbox" aria-checked="true">Extra protection €4</div>';
  for (const source of [summary, unclear, custom]) {
    const { findings } = inspectPage(source);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].patch, undefined);
    assert.equal(findings[0].severity, "yellow");
  }
});

test("requires evidence of a real native checkout gate and treats a deadline as unverified", () => {
  const html = '<h1>상품 결제</h1><span>무료시청</span><p>할인 마감까지 04:30</p>' +
    '<form><label><input id="marketing" type="checkbox" required>광고 수신 구독</label><button>결제하기</button></form>';
  const page = new JSDOM(html);
  const form = page.window.document.querySelector("form");
  assert.equal(form.checkValidity(), false);
  page.window.document.querySelector("#marketing").checked = true;
  assert.equal(form.checkValidity(), true);
  assert.deepEqual(inspectPage(html).findings.map(item => [item.typeId,item.severity]), [
    ["time-limit","yellow"],["forced-enrollment","red"],
  ]);
  assert.deepEqual(inspectPage(html.replace(" required","")).findings.map(item => item.typeId), ["time-limit"]);
});

test("rejects non-static shells, unsafe ZIP paths and removes active preview content", async () => {
  assert.ok(inspectPage('<div id="root"></div><script src="/app.js"></script>').limitation);
  assert.ok(inspectPage('<meta http-equiv="refresh" content="0;url=https://example.invalid/">').limitation);
  await assert.rejects(openSite(makeFile("source.zip", zipSync({ "src/main.tsx": new Uint8Array([1]) }))), /실행할 HTML/);
  await assert.rejects(openSite(makeFile("path.zip", zipSync({ "../index.html": new Uint8Array([1]) }))), /파일 경로/);
  const source = '<!doctype html><meta http-equiv="refresh" content="1; url=https://example.invalid/">' +
    '<base href="https://example.invalid/"><script>window.fixtureMarker = true;</script><iframe src="https://example.invalid/"></iframe>' +
    '<link rel=prefetch href="https://example.invalid/"><img src="https://example.invalid/" onerror="window.fixtureMarker = true">' +
    '<a href="https://example.invalid/">Link</a><form action="https://example.invalid/"><button>Submit</button></form>';
  const bundle = await openSite(html(source));
  const preview = createPreview(source, bundle, bundle.pages[0], undefined, []);
  assert.equal(preview.omitted, true);
  assert.match(preview.html, /Content-Security-Policy/);
  assert.doesNotMatch(preview.html, /example\.invalid|fixtureMarker|<iframe|<base|onerror=|http-equiv="refresh"/);
});



test("exports only the chosen patch and retains other defaults", async () => {
  const source = '<h1>장바구니</h1><label><input id="a" type="checkbox" checked>보험 추가 3,000원</label>' +
    '<label><input id="b" type="checkbox" checked>각인 추가 2,000원</label>';
  const bundle = await openSite(html(source));
  const [entry] = bundle.pages;
  const { findings } = inspectPage(source);
  assert.equal(findings.length, 2);
  const exported = await openSite(makeFile("one-change.zip", await exportSite(bundle, { [entry]: [findings[0].id] })));
  const remaining = inspectPage(readPage(exported, entry)).findings;
  assert.equal(remaining.length, 1);
  assert.match(remaining[0].location, /#b$/);
});

test("only initial radio and select choices are considered", () => {
  const source = '<h1>Checkout</h1>' +
    '<label><input type="radio" name="protect" checked>Extra protection $5</label>' +
    '<label><input type="radio" name="protect" checked>Standard protection</label>' +
    '<select name="warranty"><option>Extra warranty $12</option><option>Standard warranty</option></select>';
  const { findings } = inspectPage(source);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].label, "Extra warranty $12");
  assert.equal(findings[0].patch, undefined);
});

test("Studio Pass uses the website source, local transitions and isolated preview", async () => {
  const { analyzeWebsiteJourney } = await import("../app/website/journey-adapter.ts");
  const { resolveFlowPage } = await import("../app/website/flow.ts");
  const sample = await readFile(new URL("../public/samples/studio-pass.zip", import.meta.url));
  const bundle = await openSite(new File([new Uint8Array(sample)], "studio-pass.zip"));
  const entry = bundle.pages.find(path => path.endsWith("index.html"))!;
  const work = { ...bundle, id: "studio-pass", projectId: "sample", entry, applied: {}, created: "" };
  const { graph } = await analyzeWebsiteJourney(work);
  const manage = resolveFlowPage(bundle, entry, "manage.html");
  assert.ok(manage);
  assert.ok(graph.links.some(edge => edge.from === graph.entry && edge.to === "screen:" + manage));
  assert.ok(graph.links.some(edge => edge.kind === "script" && edge.evidence.file.endsWith("site.js")));
  assert.equal(resolveFlowPage(bundle, entry, "https://other.example/manage.html"), undefined);
  const preview = createPreview(readPage(bundle, entry), bundle, entry, undefined, [],
    { offsets: new Map(), channel: "fixture", scroll: [0, 0], interact: true, sample: true });
  assert.ok(preview.html.includes('data-lighter-page="' + manage + '"'));
  assert.ok(!preview.html.includes('src="assets/site.js"'));
});
