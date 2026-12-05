import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { exchange, figmaConfig, oauthUrl, seal, unseal } from "../../../server/figma-auth";
import { Problem } from "../../../server/project-access";
import { database, transaction } from "../../server/db";
import { authReturn } from "../auth-return";

const hash = (state: string) => createHash("sha256").update(state).digest("hex");
const statePattern = /^[A-Za-z0-9_-]{43}$/;

export async function beginFigma(user: string, requestedPath: unknown) {
  const config = figmaConfig();
  if (!config) throw new Problem("Figma 앱과 HTTPS 콜백을 먼저 설정해 주세요.", 503);
  if (new URL(config.redirect).origin !== config.local) {
    const relay = await fetch(config.redirect, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (relay?.status !== 204 || relay.headers.get("x-lighter-figma-callback") !== "ready") {
      throw new Problem("등록된 HTTPS 콜백에 연결하지 못했어요. Figma 콜백 중계를 확인해 주세요.", 503);
    }
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const key = hash(state);
  await transaction(async (db) => {
    await db.query("DELETE FROM lighter_workspace_figma_oauth WHERE user_id=$1 OR expires<now()", [user]);
    await db.query(`INSERT INTO lighter_workspace_figma_oauth(state_hash,user_id,return_path,verifier,expires)
      VALUES ($1,$2,$3,$4,now()+interval '10 minutes')`,
      [key, user, authReturn(requestedPath), seal(verifier, "workspace-verifier:" + key)]);
  });
  return oauthUrl(config.client, config.redirect, state, verifier);
}

export async function receiveFigma(state: string, code: string) {
  const config = figmaConfig();
  if (!config || !statePattern.test(state) || !code || code.length > 2048) throw new Problem("Figma 인증 요청이 올바르지 않아요.");
  const key = hash(state);
  const { rows: [flow] } = await database().query(`UPDATE lighter_workspace_figma_oauth SET claimed=true
    WHERE state_hash=$1 AND NOT claimed AND expires>now() RETURNING verifier`, [key]);
  if (!flow) throw new Problem("Figma 연결 요청이 만료됐어요. 다시 연결해 주세요.");
  const token = await exchange("/v1/oauth/token", new URLSearchParams({
    redirect_uri: config.redirect, code, grant_type: "authorization_code", code_verifier: unseal(flow.verifier, "workspace-verifier:" + key),
  }));
  if (!token.user_id_string || !token.refresh_token) throw new Problem("Figma 계정을 확인하지 못했어요.");
  await database().query("UPDATE lighter_workspace_figma_oauth SET pending=$2, expires=now()+interval '2 minutes' WHERE state_hash=$1",
    [key, seal(JSON.stringify(token), "workspace-pending:" + key)]);
  return new URL("/api/figma/finish?" + new URLSearchParams({ state }), config.local);
}

export async function finishFigma(user: string, state: string) {
  const config = figmaConfig();
  if (!config || !statePattern.test(state)) throw new Problem("Figma 인증 요청이 올바르지 않아요.");
  const key = hash(state);
  return transaction(async (db) => {
    const { rows: [flow] } = await db.query(`DELETE FROM lighter_workspace_figma_oauth
      WHERE state_hash=$1 AND user_id=$2 AND pending IS NOT NULL AND expires>now() RETURNING return_path,pending`, [key, user]);
    if (!flow) throw new Problem("연결을 시작한 Lighter 계정으로 다시 시도해 주세요.");
    const token = JSON.parse(unseal(flow.pending, "workspace-pending:" + key));
    await db.query(`INSERT INTO lighter_figma_connections(user_id,figma_user_id,access_token,refresh_token,expires)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO UPDATE SET figma_user_id=excluded.figma_user_id,
      access_token=excluded.access_token, refresh_token=excluded.refresh_token, expires=excluded.expires`,
      [user, token.user_id_string, seal(token.access_token, "access:" + user),
        seal(token.refresh_token, "refresh:" + user), new Date(Date.now() + token.expires_in * 1000)]);
    return new URL(authReturn(flow.return_path), config.local);
  });
}
