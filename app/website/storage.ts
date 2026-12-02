import type { AppliedChanges, WebsiteSummary, WebsiteWork } from "./archive.ts";

const databaseName = "lighter.websites.v1";
const works = "works";
const summaries = "summaries";

async function transaction<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(works, { keyPath: "id" });
      request.result.createObjectStore(summaries, { keyPath: "id" }).createIndex("projectId", "projectId");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([works, summaries], mode);
      const request = run(tx);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? new Error("브라우저 저장소 작업을 완료하지 못했어요."));
    });
  } finally {
    db.close();
  }
}

type WorkRecord = { id: string; original: Omit<WebsiteWork, "applied"> };
type SummaryRecord = WebsiteSummary & { projectId: string; applied: AppliedChanges };

export async function saveNewWork(work: WebsiteWork) {
  const { applied, ...original } = work;
  const { id, name, projectId, created, entry } = original;
  await transaction("readwrite", (tx) => {
    tx.objectStore(works).add({ id, original } satisfies WorkRecord);
    return tx.objectStore(summaries).add({ id, name, projectId, created, entry, applied } satisfies SummaryRecord);
  });
}

export async function listWorks(projectId: string): Promise<WebsiteSummary[]> {
  const results: SummaryRecord[] = await transaction("readonly", (tx) => tx.objectStore(summaries).index("projectId").getAll(projectId));
  return results.sort((a, b) => b.created.localeCompare(a.created));
}

export async function deleteProjectWorks(projectId: string) {
  await transaction("readwrite", (tx) => {
    const originals = tx.objectStore(works);
    const store = tx.objectStore(summaries);
    const request = store.index("projectId").getAllKeys(projectId);
    request.onsuccess = () => {
      for (const id of request.result) {
        originals.delete(id);
        store.delete(id);
      }
    };
    return request;
  });
}

export async function deleteWebsiteWork(projectId: string, id: string) {
  await transaction("readwrite",(tx)=>{
    const summariesStore = tx.objectStore(summaries);
    const request = summariesStore.get(id);
    request.onsuccess = ()=>{
      if (request.result?.projectId!==projectId) {tx.abort();return;}
      summariesStore.delete(id);
      tx.objectStore(works).delete(id);
    };
    return request;
  });
}

export async function loadWork(projectId: string, id: string): Promise<WebsiteWork | undefined> {
  const [record, summary]: [WorkRecord | undefined, SummaryRecord | undefined] = await Promise.all([
    transaction("readonly", (tx) => tx.objectStore(works).get(id)),
    transaction("readonly", (tx) => tx.objectStore(summaries).get(id)),
  ]);
  if (record?.original.projectId === projectId && summary?.projectId === projectId) return { ...record.original, applied: summary.applied };
}

export async function loadChanges(projectId: string, id: string): Promise<AppliedChanges | undefined> {
  const summary: SummaryRecord | undefined = await transaction("readonly", (tx) => tx.objectStore(summaries).get(id));
  if (summary?.projectId === projectId) return summary.applied;
}

export async function changeFinding(id: string, page: string, finding: string, apply: boolean): Promise<AppliedChanges> {
  let applied: AppliedChanges = {};
  await transaction("readwrite", (tx) => {
    const store = tx.objectStore(summaries);
    const request = store.get(id);
    request.onsuccess = () => {
      const record: SummaryRecord | undefined = request.result;
      if (!record) { tx.abort(); return; }
      const items = new Set(Object.hasOwn(record.applied, page) ? record.applied[page] : []);
      if (apply) items.add(finding);
      else items.delete(finding);
      applied = { ...record.applied, [page]: [...items] };
      store.put({ ...record, applied });
    };
    return request;
  });
  return applied;
}

