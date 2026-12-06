import type { NextRequest } from "next/server";
import { analyzeProject } from "../../../lib/analyze-project";
import { hasControl, privatePath, readProject, zipLimit } from "../../../lib/import-project";
import { groupJourneys } from "../../../lib/server/journey-ai";
import { createTeam, createTeamReview, getTeamProject, idPattern, listTeams, teamJson, teamWriteAllowed } from "../../../lib/server/team-projects";
import { displayNameError } from "../../../lib/team-project";

export const runtime = "nodejs";
const uploadLimit = zipLimit + 32 * 1024;

async function readUpload(request: Request) {
  const type = request.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data;") || Number(request.headers.get("content-length")) > uploadLimit) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > uploadLimit) { await reader.cancel(); return null; }
    chunks.push(Uint8Array.from(value).buffer);
  }
  return new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
}

export async function GET(request: NextRequest) {
  try {
    const projects = await listTeams(request, request.nextUrl.searchParams.get("repository") === "1");
    return projects === null ? teamJson({ error: "로그인한 계정을 다시 확인해 주세요." }, 403) : teamJson({ projects });
  }
  catch { return teamJson({ error: "참여한 팀 프로젝트를 불러오지 못했습니다." }, 503); }
}

export async function POST(request: NextRequest) {
  if (!teamWriteAllowed(request)) return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
  if (!process.env.DATABASE_URL?.trim()) return teamJson({ error: "팀 저장소가 연결되지 않았습니다." }, 503);
  const input = await readUpload(request).catch(() => null);
  if (!input) return teamJson({ error: "20 MB 이하 ZIP을 다시 선택해 주세요." }, 400);
  const name = String(input.get("displayName") ?? "").trim();
  const parent = input.get("parent");
  if (parent !== null && (typeof parent !== "string" || !idPattern.test(parent) || !await getTeamProject(request, parent).catch(() => null))) {
    return teamJson({ error: "팀 프로젝트에 접근할 수 없습니다." }, 404);
  }
  const nameError = displayNameError(name);
  if (!parent && (nameError || hasControl(name))) return teamJson({ error: nameError || "표시 이름을 다시 입력해 주세요." }, 400);
  const title = input.get("projectName");
  if (title !== null && (typeof title !== "string" || !title.trim() || title.trim().length > 100 || hasControl(title))) {
    return teamJson({ error: "프로젝트 이름은 한 줄로 100자까지 입력해 주세요." }, 400);
  }
  const file = input.get("archive");
  if (!(file instanceof File) || file.name.length > 255 || hasControl(file.name)) {
    return teamJson({ error: "프로젝트 ZIP을 선택해 주세요." }, 400);
  }
  let draft;
  try { draft = await readProject(file, () => {}); }
  catch (error) {
    return teamJson({ error: error instanceof Error && /[가-힣]/.test(error.message) ? error.message : "ZIP을 읽지 못했습니다." }, 400);
  }
  if (draft.project.files.some(({ originalPath, path }) => privatePath(originalPath ?? path))) {
    return teamJson({ error: "숨김 파일이나 비공개 설정 파일이 있습니다. 공유할 파일만 담아 ZIP을 다시 만들어 주세요." }, 400);
  }
  const startId = input.get("entry");
  const entry = startId === null ? draft.entry : draft.project.pages.find(({ id }) => id === startId);
  if (!entry) return teamJson({ error: "프로젝트의 시작 페이지를 선택해 주세요." }, 400);
  const project = { ...draft.project, name: title?.trim() ?? draft.project.name, entryPageId: entry.id };
  try {
    const analysis = project.figma ? undefined : await analyzeProject(project, draft.blobs,
      (graph) => groupJourneys(graph, AbortSignal.any([request.signal, AbortSignal.timeout(14_000)])));
    const lastScreen = project.screens.find(({ pageId }) => pageId === entry.id)!.id;
    const snapshot = { project, analysis, lastScreen, openedAt: Date.now(), directories: draft.directories };
    const archive = Buffer.from(await file.arrayBuffer());
    return typeof parent === "string" ? await createTeamReview(request, parent, snapshot, archive) : await createTeam(request, snapshot, archive, name);
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    console.error("[team save]", typeof code === "string" && /^[A-Z0-9_]{1,24}$/.test(code) ? code : "unknown");
    return teamJson({ error: "팀 프로젝트를 저장하지 못했습니다. 잠시 뒤 ZIP으로 다시 시도해 주세요." }, 503);
  }
}
