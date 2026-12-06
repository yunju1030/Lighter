import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import * as first from "../lib/personal-cloud.ts";
import type { SavedProject } from "../lib/import-project.ts";
import type { ProjectSummary, ProjectView } from "../lib/project-storage.ts";

// Each module instance has its own browser memory cache and write queues.
const other = await import(new URL("../lib/personal-cloud.ts?other-device", import.meta.url).href) as typeof first;
const account = "email:local-test";
const makeRecord = (): SavedProject => ({
  project: {
    id: `project:${crypto.randomUUID()}`, name: "초안", origin: "upload", runtime: "static-web", entryPageId: "page:1",
    files: [], versions: [], pages: [], screens: [{ id: "screen:1", pageId: "page:1", title: "검토", state: "default" }],
    transitions: [], elements: [], findings: [], history: [],
  },
  blobs: {}, lastScreen: "screen:1", openedAt: 0,
});

function storage(t: TestContext) {
  type Manifest = { transfer: string; revision: number; parts: number; view: ProjectView };
  let current: Manifest | undefined;
  const transfers = new Map<string, Blob[]>();
  const trace = {
    rawReads: 0, commits: 0, conflicts: 0, patches: [] as ProjectView[],
    beforeCommit: undefined as (() => Promise<void>) | undefined,
    beforePatch: undefined as (() => Promise<void>) | undefined,
    loseCommitReply: false, missOnePart: false,
  };
  const absent = () => Response.json({ error: "찾을 수 없어요." }, { status: 404 });
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "same-origin");
    if (new Headers(init.headers).get("X-Lighter-Account") !== account) return absent();
    const params = new URL(path, "http://localhost").searchParams;
    const transfer = params.get("transfer")!;
    const part = Number(params.get("part"));
    switch (init.method ?? "GET") {
      case "GET": {
        if (!params.has("part")) return current ? Response.json(current) : absent();
        trace.rawReads++;
        if (trace.missOnePart) { trace.missOnePart = false; return absent(); }
        const bytes = transfers.get(transfer)?.[part];
        return current?.transfer === transfer && bytes ? new Response(bytes) : absent();
      }
      case "PUT": {
        const bytes = init.body as Blob;
        assert.ok(bytes.size <= 2 * 1024 * 1024);
        if (!transfers.has(transfer)) transfers.set(transfer, []);
        transfers.get(transfer)![part] = bytes;
        break;
      }
      case "POST": {
        const incoming = JSON.parse(String(init.body)) as { base: number | null; transfer: string; parts: number; summary: ProjectSummary };
        const intervene = trace.beforeCommit;
        trace.beforeCommit = undefined;
        await intervene?.();
        if ((current?.revision ?? null) !== incoming.base) {
          trace.conflicts++;
          return Response.json({ error: "다른 기기에 새 작업본이 있어요." }, { status: 409 });
        }
        assert.equal(transfers.get(incoming.transfer)?.length, incoming.parts);
        current = { transfer: incoming.transfer, parts: incoming.parts, revision: (incoming.base ?? 0) + 1,
          view: current?.view ?? { lastScreen: incoming.summary.lastScreen } };
        trace.commits++;
        if (trace.loseCommitReply) { trace.loseCommitReply = false; throw new Error("connection closed"); }
        return Response.json({ revision: current.revision });
      }
      case "PATCH": {
        if (!current) return absent();
        const patch = JSON.parse(String(init.body)) as ProjectView;
        trace.patches.push(patch);
        const wait = trace.beforePatch;
        trace.beforePatch = undefined;
        await wait?.();
        current.view = { ...current.view, ...patch };
        break;
      }
      case "DELETE": current = undefined; break;
      default: assert.fail("unexpected request " + init.method);
    }
    return new Response(null, { status: 204 });
  });
  return trace;
}

test("a second device restores multi-part binary, UTF-8 and empty files; cached bytes are scoped to the signed-in account", async (t) => {
  const trace = storage(t);
  const record = makeRecord();
  const bytes = Uint8Array.from({ length: 2 * 1024 * 1024 + 84 }, (_, i) => i % 251);
  record.blobs = { picture: new Blob([bytes], { type: "image/png" }), page: new Blob(["<p>원문</p>"]), empty: new Blob([]) };
  trace.loseCommitReply = true;
  const id = await first.cloudCreate(account, record);
  assert.equal(trace.commits, 1);
  trace.missOnePart = true;
  const restored = await other.cloudRead(account, id);
  assert.ok(restored);
  assert.deepEqual(new Uint8Array(await restored.blobs.picture.arrayBuffer()), bytes);
  assert.equal(restored.blobs.picture.type, "image/png");
  assert.equal(restored.blobs.empty.size, 0);
  assert.equal(await restored.blobs.page.text(), "<p>원문</p>");
  const downloads = trace.rawReads;
  assert.ok(downloads >= 3);
  restored.project.name = "변경된 복사본";
  assert.equal((await other.cloudRead(account, id))?.project.name, "초안");
  assert.equal(await other.cloudRead("email:another-account", id), undefined);
  assert.equal(trace.rawReads, downloads);
});

test("concurrent edits reapply to the latest committed revision and an in-flight upload cannot recreate a deleted project", async (t) => {
  const trace = storage(t);
  const id = await first.cloudCreate(account, makeRecord());
  trace.beforeCommit = async () => {
    await other.cloudUpdate(account, id, r => ({ ...r, project: { ...r.project, name: "원격 수정" } }));
  };
  const updated = await first.cloudUpdate(account, id, r => ({ ...r, project: { ...r.project, name: r.project.name + " + 내 수정" } }));
  assert.equal(updated.project.name, "원격 수정 + 내 수정");
  assert.equal(trace.conflicts, 1);
  trace.beforeCommit = () => other.cloudDelete(account, id);
  await assert.rejects(first.cloudUpdate(account, id, r => ({ ...r, openedAt: 1 })), /찾을 수 없어요/);
  assert.equal(await first.cloudRead(account, id), undefined);
  assert.equal(trace.commits, 3);
});

test("selection and viewport patches from one tab reach the server in user order even when the first write is delayed", async (t) => {
  const trace = storage(t);
  const id = await first.cloudCreate(account, makeRecord());
  const hold = Promise.withResolvers<void>();
  trace.beforePatch = () => hold.promise;
  const viewport = (zoom: number) => ({ canvasView: { viewport: { x: 0, y: 10, zoom } } });
  const a = first.cloudView(account, id, viewport(.5));
  const b = first.cloudView(account, id, viewport(1));
  await setImmediate();
  assert.deepEqual(trace.patches, [viewport(.5)]);
  hold.resolve();
  await Promise.all([a, b]);
  assert.deepEqual(trace.patches, [viewport(.5), viewport(1)]);
  assert.deepEqual((await other.cloudRead(account, id))?.canvasView, viewport(1).canvasView);
});
