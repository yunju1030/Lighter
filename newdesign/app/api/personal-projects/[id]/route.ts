import type { CanvasPoint, CanvasView } from "../../../../lib/import-project";
import type { ScreenId } from "../../../../lib/domain";
import { boundedJson } from "../../../../lib/server/bounded-json";
import { object } from "../../../../lib/server/inspection-request";
import {
  badInput, commitPersonal, deletePersonal, maxParts, partBytes, patchPersonalView, personalManifest,
  personalPart, stagePersonalPart, StorageFailure, withPersonalAccount,
} from "../../../../lib/server/personal-projects";
import { idPattern, teamJson, teamPrivateHeaders } from "../../../../lib/server/team-projects";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const screenId = (v: unknown): v is ScreenId => typeof v === "string" && /^screen:[\w-]{1,72}$/.test(v);
const number = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const point = (p: unknown): p is CanvasPoint => object(p) && number(p.x) && number(p.y);

function readView(input: unknown) {
  if (!object(input)) throw badInput();
  const view: { lastScreen?: ScreenId; openScreenIds?: ScreenId[]; canvasView?: CanvasView } = {};
  if ("lastScreen" in input) {
    if (!screenId(input.lastScreen)) throw badInput();
    view.lastScreen = input.lastScreen;
  }
  if ("openScreenIds" in input) {
    if (!Array.isArray(input.openScreenIds) || input.openScreenIds.length > 1000 || !input.openScreenIds.every(screenId)) throw badInput();
    view.openScreenIds = [...new Set(input.openScreenIds)];
  }
  if ("canvasView" in input) {
    const value = input.canvasView;
    if (!object(value)) throw badInput();
    const canvas: CanvasView = {};
    if ("journeyIndex" in value) {
      const index = value.journeyIndex;
      if (index !== "summary" && index !== null && !(number(index) && Number.isSafeInteger(index) && index >= 0)) throw badInput();
      canvas.journeyIndex = index;
    }
    if ("viewport" in value) {
      const v = value.viewport;
      if (!object(v) || !number(v.x) || !number(v.y) || !number(v.zoom) || v.zoom <= 0) throw badInput();
      canvas.viewport = { x: v.x, y: v.y, zoom: v.zoom };
    }
    if ("framePositions" in value) {
      if (!object(value.framePositions)) throw badInput();
      const entries = Object.entries(value.framePositions);
      if (entries.length > 1000) throw badInput();
      canvas.framePositions = {};
      for (const [key,p] of entries) {
        if (!screenId(key) || !point(p)) throw badInput();
        canvas.framePositions[key] = { x:p.x, y:p.y };
      }
    }
    view.canvasView = canvas;
  }
  return view;
}

async function projectId(context: Context) {
  const { id } = await context.params;
  if (!idPattern.test(id)) throw new StorageFailure(404, "프로젝트를 찾을 수 없어요.");
  return id.toLowerCase();
}

function partLocation(query: URLSearchParams) {
  const transfer = query.get("transfer");
  const part = query.get("part");
  if (!transfer || !idPattern.test(transfer) || part === null || !/^\d{1,2}$/.test(part) || Number(part) >= maxParts) throw badInput();
  return { transfer:transfer.toLowerCase(), part:Number(part) };
}

async function readPart(request: Request) {
  const tooLarge = () => new StorageFailure(413, "프로젝트 파일 조각이 너무 커요.");
  if (Number(request.headers.get("content-length")) > partBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw badInput();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > partBytes) { await reader.cancel(); throw tooLarge(); }
    chunks.push(value);
  }
  if (!total) throw badInput();
  return Buffer.concat(chunks, total);
}

export function GET(request: Request, context: Context) {
  return withPersonalAccount(request, async owner => {
    const id = await projectId(context);
    const query = new URL(request.url).searchParams;
    if (!query.has("transfer") && !query.has("part")) return teamJson(await personalManifest(owner,id));
    const { transfer,part } = partLocation(query);
    const bytes = await personalPart(owner,id,transfer,part);
    return new Response(new Uint8Array(bytes), { headers: { ...teamPrivateHeaders, "Content-Type": "application/octet-stream" } });
  });
}

export function PUT(request: Request, context: Context) {
  return withPersonalAccount(request, async owner => {
    const id = await projectId(context);
    const { transfer,part } = partLocation(new URL(request.url).searchParams);
    await stagePersonalPart(owner,id,transfer,part,await readPart(request));
    return new Response(null,{status:204,headers:teamPrivateHeaders});
  });
}

export function POST(request: Request, context: Context) {
  return withPersonalAccount(request, async owner => {
    const id = await projectId(context);
    const data = await boundedJson(request,256 * 1024);
    if (!object(data) || typeof data.transfer !== "string" || !idPattern.test(data.transfer) || !number(data.parts) ||
        !Number.isInteger(data.parts) || data.parts < 1 || data.parts > maxParts ||
        (data.base !== null && !(number(data.base) && Number.isSafeInteger(data.base) && data.base >= 1))) throw badInput();
    const s = data.summary;
    if (!object(s) || s.id !== "project:" + id || typeof s.name !== "string" || !s.name.trim() || s.name.length > 512 ||
        !number(s.openedAt) || !Number.isSafeInteger(s.openedAt) || s.openedAt < 0 ||
        !screenId(s.lastScreen) || (s.parentProjectId !== undefined && !(typeof s.parentProjectId === "string" &&
        s.parentProjectId.startsWith("project:") && idPattern.test(s.parentProjectId.slice(8))))) throw badInput();
    const details = s.details;
    if (details !== undefined && (!object(details) || (details.kind !== "ZIP" && details.kind !== "Figma") ||
      [details.warnings, details.cautions].some((n) => n !== undefined && (!number(n) || !Number.isSafeInteger(n) || n < 0)) ||
      (details.flowReview !== undefined && typeof details.flowReview !== "boolean"))) throw badInput();
    const summary = { ...readView(s), lastScreen:s.lastScreen, name:s.name, openedAt:s.openedAt, parentProjectId:s.parentProjectId,
      details: details as import("../../../../lib/project-details").ProjectDetails | undefined };
    return teamJson({ revision:await commitPersonal(owner,id,data.transfer.toLowerCase(),data.parts,data.base,summary) });
  });
}

export function PATCH(request: Request, context: Context) {
  return withPersonalAccount(request, async owner => {
    const id = await projectId(context);
    const view = readView(await boundedJson(request,256 * 1024));
    if (!Object.keys(view).length) throw badInput();
    await patchPersonalView(owner,id,view);
    return new Response(null,{status:204,headers:teamPrivateHeaders});
  });
}

export function DELETE(request: Request, context: Context) {
  return withPersonalAccount(request, async owner => {
    await deletePersonal(owner,await projectId(context));
    return new Response(null,{status:204,headers:teamPrivateHeaders});
  });
}
