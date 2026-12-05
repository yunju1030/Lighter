import type { NextRequest } from "next/server";
import { setTimeout as sleep } from "node:timers/promises";
import { boundedJson } from "../../../../../lib/server/bounded-json";
import { readCommentMutation, readTeamComments, writeTeamComment } from "../../../../../lib/server/team-comments";
import { idPattern, teamJson, teamPrivateHeaders, teamSessionHash, teamWriteAllowed } from "../../../../../lib/server/team-projects";

import { isCursorPoint } from "../../../../../lib/team-presence";
import { moveCursor } from "../../../../../lib/server/team-presence";

export const runtime = "nodejs";
export const maxDuration = 45;
const denied = { error: "이 팀의 댓글에 접근할 수 없습니다." };

function commentData({ displayName, revision, editing, threads }: NonNullable<Awaited<ReturnType<typeof readTeamComments>>>) {
  return JSON.stringify({ displayName, revision, editing, threads });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idPattern.test(id)) return teamJson(denied, 404);
  try {
    const session = await teamSessionHash(request);
    if (!session) return teamJson(denied, 404);
    const streamRequested = request.nextUrl.searchParams.get("stream") === "1";
    const cursorParam = request.nextUrl.searchParams.get("cursor");
    const cursorId = streamRequested && cursorParam && idPattern.test(cursorParam) ? cursorParam : undefined;
    const initial = await readTeamComments(session, id, undefined, request.signal, cursorId);
    if (!initial) return teamJson(denied, 404);
    if (!streamRequested) return teamJson(initial);
    const control = new AbortController();
    const rotation = AbortSignal.timeout(25_000);
    const deadline = AbortSignal.any([request.signal, control.signal, rotation]);
    const encoder = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      async start(stream) {
        function send(message: string) { if (!deadline.aborted) stream.enqueue(encoder.encode(message)); }
        try {
          let revision = initial.revision;
          let editing = JSON.stringify(initial.editing);
          send(`retry: 700\nid: ${revision}\ndata: ${commentData(initial)}\n\n`);
          let layoutRevision = initial.layout?.revision;
          let activeUntil = 0;
          if (initial.layout) send(`event: layout\ndata: ${JSON.stringify(initial.layout)}\n\n`);
          let lastCursors = JSON.stringify(initial.cursors);
          if (cursorId) send(`event: cursors\ndata: ${lastCursors}\n\n`);
          let nextHeartbeat = Date.now() + 8000;
          while (!deadline.aborted) {
            await sleep(Date.now() < activeUntil ? 160 : 450, undefined, { signal: deadline });
            const snapshot = await readTeamComments(session, id, revision, deadline, cursorId, layoutRevision);
            if (!snapshot) { send("event: denied\ndata: {}\n\n"); break; }
            if (cursorId) {
              const nextCursors = JSON.stringify(snapshot.cursors);
              if (lastCursors !== nextCursors) {
                lastCursors = nextCursors;
                activeUntil = Date.now() + 1800;
                send(`event: cursors\ndata: ${nextCursors}\n\n`);
              }
            }
            const nextEditing = JSON.stringify(snapshot.editing);
            if (snapshot.layout) {
              layoutRevision = snapshot.layout.revision;
              activeUntil = Date.now() + 1800;
              send(`event: layout\ndata: ${JSON.stringify(snapshot.layout)}\n\n`);
            }
            if (snapshot.threads || editing !== nextEditing) {
              revision = snapshot.revision;
              editing = nextEditing;
              send(`id: ${revision}\ndata: ${commentData(snapshot)}\n\n`);
            } else if (Date.now() >= nextHeartbeat) {
              send(": keepalive\n\n");
              nextHeartbeat = Date.now() + 8000;
            }
          }
        } catch { /* EventSource reconnects and receives the latest authorized snapshot. */ }
        finally {
          if (!control.signal.aborted) stream.close();
        }
      },
      cancel() { control.abort(); },
    }), { headers: { ...teamPrivateHeaders, "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
  } catch { return teamJson({ error: "댓글 연결을 열 수 없습니다." }, 503); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!teamWriteAllowed(request) || !idPattern.test(id)) return teamJson(denied, 403);
  const command = readCommentMutation(await boundedJson(request, 14_000));
  if (!command) return teamJson({ error: "댓글 내용과 위치를 확인해 주세요." }, 400);
  try {
    const result = await writeTeamComment(request, id, command);
    if (result === "ok") return new Response(null, { status: 204, headers: teamPrivateHeaders });
    return result === "denied" ? teamJson(denied, 404) : teamJson({ error: "스레드 상태가 바뀌었거나 페이지를 찾을 수 없습니다." }, 409);
  } catch { return teamJson({ error: "댓글을 저장하지 못했습니다. 다시 시도해 주세요." }, 503); }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await teamSessionHash(request);
  if (!session || !teamWriteAllowed(request) || !idPattern.test(id)) return teamJson(denied, 403);
  const input = await boundedJson(request, 768);
  if (!input || typeof input !== "object" || !("id" in input) || typeof input.id !== "string" ||
      !idPattern.test(input.id) || !("sequence" in input) || typeof input.sequence !== "number" ||
      !Number.isSafeInteger(input.sequence) || input.sequence < 0 || !("point" in input) ||
      (input.point !== null && !isCursorPoint(input.point))) {
    return teamJson({ error: "커서 위치를 확인해 주세요." }, 400);
  }
  try {
    return await moveCursor(id, input.id, session, input.sequence, input.point, request.signal)
      ? new Response(null, { status: 204, headers: teamPrivateHeaders }) : teamJson(denied, 404);
  } catch { return teamJson({ error: "팀 커서 위치를 공유하지 못했습니다." }, 503); }
}
