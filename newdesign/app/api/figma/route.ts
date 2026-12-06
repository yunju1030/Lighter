import type { NextRequest } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { auth, authConfigured, availableLoginMethods, validAccountId } from "../../../server/auth";
import { database, transaction } from "../../../server/db";
import { beginFigma } from "../../../lib/server/figma-oauth";
import { importFigma } from "../../../lib/server/figma-import";
import { getTeamProject, idPattern, teamJson, teamWriteAllowed } from "../../../lib/server/team-projects";
import { figmaAccess, figmaConfig, seal, unseal } from "../../../../server/figma-auth";
import { figmaRequest, getFrame, listFrames, parseFigmaLink, verifiedTextAnchor } from "../../../../server/figma-api";
import { Problem } from "../../../../server/project-access";
import { boundedJson } from "../../../lib/server/bounded-json";
import { ensureWorkspaceSchema } from "../../../lib/server/workspace-schema";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!teamWriteAllowed(request)) return teamJson({ error: "같은 사이트에서 다시 시도해 주세요." }, 403);
  try {
    const user = authConfigured() ? (await auth())?.user?.id : undefined;
    if (!validAccountId(user) || !user) {
      return teamJson({ error: "Lighter 계정에 로그인해 주세요.", loginMethods: availableLoginMethods() }, 401);
    }
    await ensureWorkspaceSchema();
    const data = await boundedJson(request, 12_000) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Problem("가져오기 요청을 읽지 못했어요.");
    if (data.team !== undefined &&
        (typeof data.team !== "string" || !idPattern.test(data.team) || !await getTeamProject(request, data.team))) {
      throw new Problem("이 팀 프로젝트에 접근할 수 없어요.", 404);
    }
    if (data.action === "status") {
      const configured = Boolean(figmaConfig());
      const connected = configured && Boolean((await database().query("SELECT 1 FROM lighter_figma_connections WHERE user_id=$1", [user])).rowCount);
      return teamJson({ configured, connected });
    }
    if (data.action === "connect") return teamJson({ url: await beginFigma(user, data.next) });
    if (data.action === "disconnect") {
      await transaction(async (db) => {
        await db.query("DELETE FROM lighter_workspace_figma_oauth WHERE user_id=$1", [user]);
        await db.query("DELETE FROM lighter_figma_connections WHERE user_id=$1", [user]);
      });
      return teamJson({ connected: false });
    }
    const link = parseFigmaLink(data.link);
    const token = await figmaAccess(user);
    if (data.action === "list") return teamJson(await listFrames(token, link));
    if (data.action === "import") return await importFigma(token, data);
    if (data.action === "comment-preview" || data.action === "comment-send") {
      const message = typeof data.message === "string" ? data.message.trim() : "";
      const evidence = typeof data.evidence === "string" ? data.evidence.slice(0, 2000) : "";
      if (!message || message.length > 2000 || !link.preferred) throw new Problem("프레임과 댓글 내용을 확인해 주세요.");
      const digest = createHash("sha256").update(JSON.stringify([link.fileKey, link.preferred, message, evidence])).digest("hex");
      const binding = "workspace-comment:" + user;
      const current = await getFrame(token, link.fileKey, link.preferred);
      const anchor = evidence ? verifiedTextAnchor(current.frame, evidence) : undefined;
      if (data.action === "comment-preview") {
        const proof = seal(JSON.stringify({ digest, anchor, version: current.version, id: randomUUID(), expires: Date.now() + 300_000 }), binding);
        return teamJson({ proof, anchored: Boolean(anchor) });
      }
      let approval;
      try {
        if (data.confirm !== true || typeof data.proof !== "string" || data.proof.length > 2000) throw new Error();
        approval = JSON.parse(unseal(data.proof, binding));
        if (approval.digest !== digest || approval.expires < Date.now() || approval.version !== current.version ||
            JSON.stringify(approval.anchor) !== JSON.stringify(anchor)) throw new Error();
      } catch { throw new Problem("프레임이나 댓글이 바뀌었어요. 다시 미리보기해 주세요.", 409); }
      const claim = await database().query("INSERT INTO lighter_workspace_figma_comments(id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [approval.id, user]);
      if (!claim.rowCount) {
        const { rows: [prior] } = await database().query("SELECT remote_id FROM lighter_workspace_figma_comments WHERE id=$1 AND user_id=$2", [approval.id, user]);
        if (prior?.remote_id) return teamJson({ sent: true });
        throw new Problem("이미 전송을 시도했어요. 중복 전송 전에 Figma에서 확인해 주세요.", 409);
      }
      try {
        const posted = await figmaRequest<{ id: string }>(token, "files/" + link.fileKey + "/comments", { message, ...(anchor ? { client_meta: anchor } : {}) });
        if (!posted.id) throw new Error();
        await database().query("UPDATE lighter_workspace_figma_comments SET remote_id=$2 WHERE id=$1", [approval.id, posted.id]);
      } catch (error) {
        if (error instanceof Problem && [400, 401, 403, 404, 429].includes(error.status)) {
          await database().query("DELETE FROM lighter_workspace_figma_comments WHERE id=$1 AND remote_id IS NULL", [approval.id]);
          throw error;
        }
        throw new Problem("전송 결과를 확인하지 못했어요. Figma에서 댓글을 먼저 확인해 주세요.", 409);
      }
      return teamJson({ sent: true });
    }
    throw new Problem("지원하지 않는 Figma 요청이에요.");
  } catch (error) {
    return error instanceof Problem ? teamJson({ error: error.message, retryAt: error.retryAt }, error.status)
      : teamJson({ error: "Figma 작업을 완료하지 못했어요. 연결을 확인하고 다시 시도해 주세요." }, 503);
  }
}
