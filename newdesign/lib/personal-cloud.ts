import type { ProjectId } from "./domain";
import type { SavedProject } from "./import-project";
import type { ProjectSummary, ProjectView } from "./project-storage";
import { projectDetails } from "./project-details.ts";

const root = "/api/personal-projects";
const partSize = 2 * 1024 * 1024;
const maxParts = 96;
const invalidSnapshot = "계정에 저장된 프로젝트를 읽을 수 없어요. 새로고침한 뒤 다시 열어 주세요.";

type Manifest = { revision: number; parts: number; transfer: string; view: ProjectView };
type Header = { format: 1; data: Omit<SavedProject, "blobs">; files: [string, number, string][] };

class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function request(account: string, path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("X-Lighter-Account", account);
  let response: Response;
  try {
    response = await fetch(path, { ...options, headers, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(45_000) });
  } catch {
    throw new RequestError(0, "계정 저장소에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  }
  if (response.ok) return response;
  const data = await response.json().catch(() => null);
  const fallback = response.status === 401 || response.status === 403 ? "로그인한 계정을 확인하고 다시 시도해 주세요."
    : response.status === 404 ? "저장된 개인 프로젝트를 찾을 수 없어요."
    : "계정 저장소에서 요청을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.";
  throw new RequestError(response.status, typeof data?.error === "string" && /[가-힣]/.test(data.error) ? data.error : fallback);
}

function endpoint(id: ProjectId) { return root + "/" + encodeURIComponent(id.slice("project:".length)); }
function json(method: string, value: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}
function missing(error: unknown) { return error instanceof RequestError && error.status === 404; }
function conflict(error: unknown) { return error instanceof RequestError && error.status === 409; }
async function readJson<T>(response: Response): Promise<T> {
  try { return await response.json() as T; }
  catch { throw new Error("계정 저장소의 응답을 읽지 못했어요. 다시 시도해 주세요."); }
}

// A short length prefix and a JSON index precede the original bytes, including zero-byte files.
// Blob slices keep their native backing store, without expanding the project into JS strings.
function pack({ blobs, ...data }: SavedProject) {
  const entries = Object.entries(blobs);
  const header: Header = { format: 1, data, files: entries.map(([key, blob]) => [key, blob.size, blob.type]) };
  const index = new Blob([JSON.stringify(header)]);
  const prefix = new ArrayBuffer(4);
  new DataView(prefix).setUint32(0, index.size);
  return new Blob([prefix, index, ...entries.map(([, blob]) => blob)]);
}

async function unpack(blob: Blob, id: ProjectId): Promise<SavedProject> {
  try {
    const size = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0);
    let offset = 4 + size;
    if (!size || offset > blob.size) throw new Error();
    const { format, data, files } = JSON.parse(await blob.slice(4, offset).text()) as Header;
    if (format !== 1 || data?.project?.id !== id || !Array.isArray(files)) throw new Error();
    const blobs: SavedProject["blobs"] = Object.create(null);
    for (const [key, bytes, mime] of files) {
      if (typeof key !== "string" || Object.hasOwn(blobs, key) || !Number.isSafeInteger(bytes) || bytes < 0 ||
          typeof mime !== "string" || offset + bytes > blob.size) throw new Error();
      blobs[key] = blob.slice(offset, offset + bytes, mime);
      offset += bytes;
    }
    if (offset !== blob.size) throw new Error();
    return { ...data, blobs };
  } catch { throw new Error(invalidSnapshot); }
}

async function inParts<T>(count: number, operation: (index: number) => Promise<T>) {
  const results: T[] = [];
  for (let index = 0; index < count; index += 4) {
    results.push(...await Promise.all(Array.from({ length: Math.min(4, count - index) }, (_, n) => operation(index + n))));
  }
  return results;
}

async function metadata(account: string, id: ProjectId) {
  const meta = await readJson<Manifest>(await request(account, endpoint(id)));
  if (!Number.isSafeInteger(meta?.revision) || !Number.isInteger(meta.parts) || meta.parts < 1 ||
      meta.parts > maxParts || !/^[\da-f-]{36}$/i.test(meta.transfer)) throw new Error(invalidSnapshot);
  return meta;
}

async function download(account: string, id: ProjectId, meta: Manifest) {
  const url = endpoint(id) + "?transfer=" + encodeURIComponent(meta.transfer) + "&part=";
  const chunks = await inParts(meta.parts, async (index) => {
    const response = await request(account, url + index);
    const chunk = await response.blob().catch(() => { throw new Error("프로젝트 파일 다운로드가 중단됐어요. 다시 열어 주세요."); });
    if (!chunk.size || chunk.size > partSize) throw new Error(invalidSnapshot);
    return chunk;
  });
  return unpack(new Blob(chunks), id);
}

// Only the currently used immutable snapshot stays in memory. No account data goes into guest storage.
let cached: { account: string; id: ProjectId; revision: number; transfer: string; record: Promise<SavedProject> } | undefined;
async function latest(account: string, id: ProjectId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let meta: Manifest;
    try { meta = await metadata(account, id); }
    catch (error) { if (missing(error)) return undefined; throw error; }
    if (!cached || cached.account !== account || cached.id !== id ||
        cached.revision !== meta.revision || cached.transfer !== meta.transfer) {
      cached = { account, id, revision: meta.revision, transfer: meta.transfer, record: download(account, id, meta) };
    }
    const entry = cached;
    try {
      return { meta, record: structuredClone({ ...await entry.record, ...meta.view }) };
    } catch (error) {
      if (cached === entry) cached = undefined;
      // A writer can replace a generation between reading its manifest and reading its individual parts.
      if (!missing(error) && !conflict(error)) throw error;
    }
  }
  throw new Error("다른 기기에서 프로젝트가 갱신되고 있어요. 잠시 후 다시 열어 주세요.");
}

async function commit(account: string, record: SavedProject, base: number | null) {
  const { project, openedAt, lastScreen, openScreenIds, canvasView } = record;
  const summary: ProjectSummary = { id: project.id, name: project.name, lastScreen, openedAt, openScreenIds, canvasView, parentProjectId: project.parentProjectId, details: projectDetails(record) };
  const payload = pack(record);
  const parts = Math.ceil(payload.size / partSize);
  if (parts > maxParts) throw new Error("이 프로젝트의 저장 용량을 초과했어요. 불필요한 파일을 줄여 주세요.");
  const transfer = crypto.randomUUID();
  const path = endpoint(project.id);
  await inParts(parts, async (index) => {
    await request(account, path + "?transfer=" + transfer + "&part=" + index, {
      method: "PUT", headers: { "Content-Type": "application/octet-stream" },
      body: payload.slice(index * partSize, (index + 1) * partSize),
    });
  });
  let revision: number;
  try {
    const result = await readJson<{ revision: number }>(await request(account, path, json("POST", { transfer, parts, base, summary })));
    if (!Number.isSafeInteger(result?.revision)) throw new Error(invalidSnapshot);
    revision = result.revision;
  } catch (error) {
    // A lost response can follow a successful transaction. Only accept our exact published generation.
    if (error instanceof RequestError && error.status > 0 && error.status < 500) throw error;
    const published = await metadata(account, project.id).catch(() => undefined);
    if (published?.transfer !== transfer) throw error;
    revision = published.revision;
  }
  cached = { account, id: project.id, revision, transfer, record: Promise.resolve(structuredClone(record)) };
}

// Content commits and small view patches each keep their local order. A multi-part
// upload does not delay navigation updates, which the server merges independently.
const writes = new Map<string, Promise<unknown>>();
const keyFor = (account: string, id: ProjectId, view = false) => JSON.stringify([account, id, view]);
function ordered<T>(key: string, action: () => Promise<T>): Promise<T> {
  const previous = writes.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(action);
  writes.set(key, next);
  const release = () => { if (writes.get(key) === next) writes.delete(key); };
  void next.then(release, release);
  return next;
}

export function cloudCreate(account: string, input: Omit<SavedProject, "openedAt">) {
  return ordered(keyFor(account, input.project.id), async () => {
    await commit(account, { ...input, openedAt: Date.now() }, null);
    return input.project.id;
  });
}

export async function cloudRead(account: string, id: ProjectId) {
  await Promise.allSettled([writes.get(keyFor(account, id)), writes.get(keyFor(account, id, true))]);
  return (await latest(account, id))?.record;
}

async function applyUpdate(account: string, id: ProjectId, update: (record: SavedProject) => SavedProject) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await latest(account, id);
    if (!current) throw new Error("저장된 개인 프로젝트를 찾을 수 없어요.");
    const next = update(current.record);
    if (next.project.id !== id) throw new Error("프로젝트 정보를 확인하고 다시 시도해 주세요.");
    if (next === current.record) return next;
    try {
      await commit(account, next, current.meta.revision);
      return next;
    } catch (error) { if (!conflict(error)) throw error; }
  }
  throw new Error("다른 기기에서 변경한 내용이 있어요. 최근 작업을 확인하고 다시 시도해 주세요.");
}

export function cloudUpdate(account: string, id: ProjectId, update: (record: SavedProject) => SavedProject) {
  return ordered(keyFor(account, id), () => applyUpdate(account, id, update));
}

export async function cloudRecent(account: string): Promise<ProjectSummary[]> {
  const data = await readJson<{ projects: ProjectSummary[] }>(await request(account, root));
  if (!Array.isArray(data?.projects)) throw new Error("저장한 프로젝트 목록을 읽지 못했어요.");
  return data.projects;
}

export function cloudView(account: string, id: ProjectId, change: ProjectView): Promise<void> {
  return ordered(keyFor(account, id, true), async () => {
    await request(account, endpoint(id), json("PATCH", change));
  });
}

export function cloudDelete(account: string, id: ProjectId) {
  return ordered(keyFor(account, id), async () => {
    await writes.get(keyFor(account, id, true))?.catch(() => {});
    await request(account, endpoint(id), { method: "DELETE" });
    if (cached?.account === account && cached.id === id) cached = undefined;
  });
}
