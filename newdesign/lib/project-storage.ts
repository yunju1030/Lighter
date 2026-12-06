import type { CanvasPoint, CanvasView, SavedProject } from "./import-project";
import type { ProjectId, ScreenId } from "./domain";

import { projectDetails, type ProjectDetails } from "./project-details";

export type ProjectSummary = { id: ProjectId; name: string; lastScreen: ScreenId; openedAt: number; openScreenIds?: ScreenId[]; canvasView?: CanvasView; parentProjectId?: ProjectId; details?: ProjectDetails };
type DeviceSummary = ProjectSummary & { accountCopy?: { owner: string } };
type DeviceRecord = SavedProject & { accountCopy?: { owner: string } };
export type ProjectView = { lastScreen?: ScreenId; openScreenIds?: ScreenId[]; canvasView?: CanvasView };

const viewKey = (id: ProjectId) => `lighter:view:${id}`;

function localView(id: ProjectId): ProjectView | undefined {
  try {
    const view = JSON.parse(localStorage.getItem(viewKey(id)) ?? "null") as Partial<ProjectView> | null;
    if (view && typeof view === "object") return {
      lastScreen: typeof view.lastScreen === "string" ? view.lastScreen : undefined,
      openScreenIds: Array.isArray(view.openScreenIds) ? view.openScreenIds.filter((item) => typeof item === "string") : undefined,
      canvasView: view.canvasView,
    };
  } catch {
    // The IndexedDB summary also serves browsers that restrict localStorage.
  }
}

export function saveLocalProjectView(id: ProjectId, lastScreen: ScreenId, opened: ScreenId[]) {
  try {
    const view = localView(id);
    const openScreenIds = [...new Set([...(view?.openScreenIds ?? []), ...opened, lastScreen])];
    localStorage.setItem(viewKey(id), JSON.stringify({ ...view, lastScreen, openScreenIds } satisfies ProjectView));
  } catch {
    // The workspace falls back to its queued IndexedDB write.
  }
}

function isCanvasPoint(value: CanvasPoint | undefined): value is CanvasPoint {
  return Number.isFinite(value?.x) && Number.isFinite(value?.y);
}

function mergeCanvasView(previous?: CanvasView, next?: CanvasView): CanvasView {
  return {
    framePositions: { ...previous?.framePositions, ...next?.framePositions },
    viewport: next?.viewport ?? previous?.viewport,
    journeyIndex: next?.journeyIndex !== undefined ? next.journeyIndex : previous?.journeyIndex,
  };
}

export async function saveCanvasView(id: ProjectId, change: CanvasView, localOnly = false, account?: string) {
  if (account) return (await import("./personal-cloud")).cloudView(account, id, { canvasView: change });
  try {
    const view = localView(id);
    localStorage.setItem(viewKey(id), JSON.stringify({ ...view, canvasView: mergeCanvasView(view?.canvasView, change) } satisfies ProjectView));
  } catch (error) {
    if (localOnly) throw error;
    await transaction(["recent"], "readwrite", (tx) => {
      const store = tx.objectStore("recent");
      const request = store.get(id) as IDBRequest<ProjectSummary>;
      request.onsuccess = () => {
        const previous = request.result;
        if (!previous) { tx.abort(); return; }
        store.put({ ...previous, canvasView: mergeCanvasView(previous.canvasView, change) } satisfies ProjectSummary);
      };
      return () => undefined;
    });
  }
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("lighter-projects", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("projects", { keyPath: "project.id" });
      request.result.createObjectStore("recent", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("저장소를 열 수 없습니다."));
  });
}

async function transaction<T>(names: string[], mode: IDBTransactionMode, run: (tx: IDBTransaction) => () => T) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const result = run(tx);
      tx.oncomplete = () => {
        try { resolve(result()); }
        catch (error) { reject(error); }
      };
      tx.onabort = () => reject(tx.error ?? new Error("저장이 취소되었습니다."));
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveProject(input: Omit<SavedProject, "openedAt">, account?: string) {
  const record = { ...input, openedAt: Date.now() };
  if (account) return (await import("./personal-cloud")).cloudCreate(account, record);
  return transaction(["projects", "recent"], "readwrite", (tx) => {
    tx.objectStore("projects").add(record);
    const summary = tx.objectStore("recent").add({
      id: record.project.id, name: record.project.name, lastScreen: record.lastScreen, openedAt: record.openedAt,
      openScreenIds: record.openScreenIds, canvasView: record.canvasView, parentProjectId: record.project.parentProjectId, details: projectDetails(record),
    } satisfies ProjectSummary);
    return () => summary.result;
  });
}

export async function readProjectRecord(id: ProjectId, account?: string) {
  if (account) return (await import("./personal-cloud")).cloudRead(account, id);
  return readDeviceProject(id);
}

export function readDeviceProject(id: ProjectId, owner?: string) {
  return transaction(["projects", "recent"], "readonly", (tx) => {
    const project = tx.objectStore("projects").get(id) as IDBRequest<DeviceRecord | undefined>;
    const recent = tx.objectStore("recent").get(id) as IDBRequest<ProjectSummary | undefined>;
    return () => {
      const record = project.result;
      if (!record || (record.accountCopy && record.accountCopy.owner !== owner)) return;
      return restoreProjectView(record, recent.result);
    };
  });
}

export function restoreProjectView<T extends SavedProject>(record: T, recent?: ProjectSummary): T {
  const view = localView(record.project.id);
  const validScreenIds = new Set(record.project.screens.map(({ id }) => id));
  const lastScreen = [view?.lastScreen, recent?.lastScreen, record.lastScreen]
    .find((screen): screen is ScreenId => screen !== undefined && validScreenIds.has(screen)) ?? record.lastScreen;
  const openScreenIds = [...new Set([...(recent?.openScreenIds ?? []), ...(view?.openScreenIds ?? []), lastScreen])]
    .filter((screen) => validScreenIds.has(screen));
  const canvas = mergeCanvasView(recent?.canvasView ?? record.canvasView, view?.canvasView);
  const { viewport } = canvas;
  const framePositions = Object.fromEntries([...validScreenIds].flatMap((screen) => {
    const point = canvas.framePositions?.[screen];
    return isCanvasPoint(point) ? [[screen, point]] : [];
  }));
  const canvasView = {
    framePositions,
    journeyIndex: canvas.journeyIndex === "summary" || canvas.journeyIndex === null ||
      Number.isSafeInteger(canvas.journeyIndex) ? canvas.journeyIndex : undefined,
    viewport: viewport && isCanvasPoint(viewport) && Number.isFinite(viewport.zoom) && viewport.zoom > 0 ? viewport : undefined,
  };
  return { ...record, lastScreen, openScreenIds, canvasView };
}

export async function recentProjects(account?: string): Promise<ProjectSummary[]> {
  if (account) return (await import("./personal-cloud")).cloudRecent(account);
  return recentDeviceProjects();
}

export function recentDeviceProjects(owner?: string) {
  return transaction(["recent"], "readonly", (tx) => {
    const request = tx.objectStore("recent").getAll() as IDBRequest<DeviceSummary[]>;
    return () => request.result.filter(({ accountCopy }) => !accountCopy || accountCopy.owner === owner);
  });
}

export async function saveDeviceProjectToAccount(id: ProjectId, owner: string) {
  const record = await readDeviceProject(id, owner);
  if (!record) throw new Error("기기에서 프로젝트를 찾을 수 없어요.");
  const { accountCopy, ...snapshot } = record;
  if (accountCopy && accountCopy.owner !== owner) throw new Error("로그인한 계정을 확인해 주세요.");
  // Keep the device bytes for retry, scoped to this owner even if upload is interrupted.
  const claimed = await transaction(["projects", "recent"], "readwrite", (tx) => {
    const projects = tx.objectStore("projects");
    const recent = tx.objectStore("recent");
    let owned = false;
    const request = projects.get(id) as IDBRequest<DeviceRecord | undefined>;
    request.onsuccess = () => {
      const current = request.result;
      if (!current || (current.accountCopy && current.accountCopy.owner !== owner)) return;
      owned = true;
      const copy = { owner };
      projects.put({ ...current, accountCopy: copy });
      const summary = recent.get(id) as IDBRequest<DeviceSummary | undefined>;
      summary.onsuccess = () => {
        if (summary.result) recent.put({ ...summary.result, accountCopy: copy });
      };
    };
    return () => owned;
  });
  if (!claimed) throw new Error("로그인한 계정을 확인해 주세요.");
  await saveProject(snapshot, owner);
}

export async function deleteProject(id: ProjectId, account?: string) {
  if (account) return (await import("./personal-cloud")).cloudDelete(account, id);
  await transaction(["projects", "recent"], "readwrite", (tx) => {
    tx.objectStore("projects").delete(id);
    tx.objectStore("recent").delete(id);
    return () => undefined;
  });
  try {
    localStorage.removeItem(viewKey(id));
  } catch {
    // The project itself has already been deleted from IndexedDB.
  }
}

export async function rememberScreen(id: ProjectId, name: string, lastScreen: ScreenId, opened: ScreenId[], account?: string) {
  if (account) return (await import("./personal-cloud")).cloudView(account, id, { lastScreen, openScreenIds: opened });
  return transaction(["recent"], "readwrite", (tx) => {
    const store = tx.objectStore("recent");
    const request = store.get(id) as IDBRequest<ProjectSummary | undefined>;
    request.onsuccess = () => {
      const previous = request.result;
      if (!previous) return; // A different tab may have deleted this project.
      const previousOpen = previous.openScreenIds ?? [previous.lastScreen];
      const openScreenIds = [...new Set([...previousOpen, ...opened, lastScreen])];
      store.put({ ...previous, id, name, lastScreen, openScreenIds, openedAt: Date.now() } satisfies ProjectSummary);
    };
    return () => undefined;
  });
}

/** Read and replace within one write transaction so different tabs cannot lose edits. */
export async function updateProjectRecord(id: ProjectId, update: (record: SavedProject) => SavedProject, account?: string) {
  if (account) return (await import("./personal-cloud")).cloudUpdate(account, id, update);
  return transaction(["projects"], "readwrite", (tx) => {
    const store = tx.objectStore("projects");
    const request = store.get(id) as IDBRequest<SavedProject | undefined>;
    let result: SavedProject | undefined;
    let error: unknown;
    request.onsuccess = () => {
      try {
        if (!request.result) throw new Error("저장된 프로젝트를 찾을 수 없습니다.");
        result = update(request.result);
        store.put(result);
      } catch (cause) {
        error = cause;
      }
    };
    return () => {
      if (!result || error) throw error ?? new Error("프로젝트를 저장하지 못했습니다.");
      return result;
    };
  });
}
