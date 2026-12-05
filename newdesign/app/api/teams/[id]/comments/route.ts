import type { NextRequest } from "next/server";
import { setTimeout as sleep } from "node:timers/promises";
import { boundedJson } from "../../../../../lib/server/bounded-json";
import { readCommentMutation, readTeamComments, writeTeamComment } from "../../../../../lib/server/team-comments";
import { idPattern, teamJson, teamPrivateHeaders, teamSessionHash, teamWriteAllowed } from "../../../../../lib/server/team-projects";

import { isCursorPoint } from "../../../../../lib/team-presence";
import { connectCursor, moveCursor } from "../../../../../lib/server/team-presence";

export const runtime = "nodejs";
export const maxDuration = 45;
const denied = { error: "이 팀의 댓글에 접근할 수 없습니다." };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idPattern.test(id)) return teamJson(denied, 404);
  try {
    const initial = await readTeamComments(request, id);
    if (!initial) return teamJson(denied, 404);
    if (request.nextUrl.searchParams.get("stream") !== "1") return teamJson(initial);
    const cursorId = request.nextUrl.searchParams.get("cursor");
    const session = await teamSessionHash(request);
    const control = new AbortController();
    const rotation = AbortSignal.timeout(25_000);
    const deadline = AbortSignal.any([request.signal, control.signal, rotation]);
    let disconnect: ReturnType<typeof connectCursor> = null;
    const encoder = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      async start(stream) {
        function send(message: string) { if (!deadline.aborted) stream.enqueue(encoder.encode(message)); }
        try {
          let revision = initial.revision;
          let editing = JSON.stringify(initial.editing);
          send(`retry: 700\nid: ${revision}\ndata: ${JSON.stringify(initial)}\n\n`);
          if (cursorId && idPattern.test(cursorId) && session) {
            disconnect = connectCursor(id, cursorId, session, initial.displayName,
              (cursors) => send(`event: cursors\ndata: ${JSON.stringify(cursors)}\n\n`));
          }
          let nextHeartbeat = Date.now() + 8000;
          while (!deadline.aborted) {
            await sleep(850, undefined, { signal: deadline });
            const snapshot = await readTeamComments(request, id, revision, deadline);
            if (!snapshot) { send("event: denied\ndata: {}\n\n"); break; }
            const nextEditing = JSON.stringify(snapshot.editing);
            if (snapshot.threads || editing !== nextEditing) {
              revision = snapshot.revision;
              editing = nextEditing;
              send(`id: ${revision}\ndata: ${JSON.stringify(snapshot)}\n\n`);
            } else if (Date.now() >= nextHeartbeat) {
              send(": keepalive\n\n");
              nextHeartbeat = Date.now() + 8000;
            }
          }
        } catch { /* EventSource reconnects and receives the latest authorized snapshot. */ }
        finally {
          disconnect?.(rotation.aborted && !request.signal.aborted && !control.signal.aborted);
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
  return moveCursor(id, input.id, session, input.sequence, input.point)
    ? new Response(null, { status: 204, headers: teamPrivateHeaders }) : teamJson(denied, 404);
}
