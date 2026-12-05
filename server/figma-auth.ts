import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { database, transaction } from "./db.ts";
import { member, Problem } from "./project-access.ts";

export const figmaScopes = ["file_content:read","file_comments:write"];
const api = "https://api.figma.com";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const statePattern = /^[A-Za-z0-9_-]{43}$/;

export function figmaConfig() {
  const { FIGMA_CLIENT_ID: client, FIGMA_CLIENT_SECRET: secret, FIGMA_REDIRECT_URI: redirect, FIGMA_TOKEN_ENCRYPTION_KEY: encoded } = process.env;
  if (!client || !secret || !redirect || !encoded || !/^[A-Za-z0-9_-]{43}$/.test(encoded)) return;
  const key = Buffer.from(encoded,"base64url");
  try {
    const url = new URL(redirect);
    const local = new URL(process.env.AUTH_URL ?? "http://127.0.0.1:3000");
    if (key.length !== 32 || url.protocol !== "https:" || url.pathname !== "/api/figma/callback" || url.search || url.hash || url.username || url.password) return;
    return { client,secret,redirect:url.toString(),local:local.origin,key };
  } catch { return; }
}

function config() {
  const value = figmaConfig();
  if (!value) throw new Problem("Figma OAuth 설정을 확인해 주세요.",503);
  return value;
}
export function seal(text: string, binding: string, key = config().key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(Buffer.from(binding));
  const bytes = Buffer.concat([cipher.update(text,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64url");
}
export function unseal(text: string, binding: string, key = config().key) {
  const bytes = Buffer.from(text,"base64url");
  const decipher = createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(binding));
  decipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString("utf8");
}

type Token = { access_token: string; refresh_token?: string; user_id_string?: string; expires_in: number };
export async function exchange(path: "/v1/oauth/token"|"/v1/oauth/refresh", params: URLSearchParams): Promise<Token> {
  const {client,secret} = config();
  const response = await fetch(api+path,{ method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(12_000),
    headers:{ Authorization:"Basic "+Buffer.from(client+":"+secret).toString("base64"), "Content-Type":"application/x-www-form-urlencoded" },body:params });
  if (!response.ok) throw new Problem("Figma 인증을 완료할 수 없어요. 앱 권한을 확인하고 다시 연결해 주세요.",response.status >= 500 ? 503 : 401);
  const token = await response.json() as Token;
  if (typeof token.access_token !== "string" || !token.access_token || !Number.isFinite(token.expires_in) || token.expires_in <= 0) throw new Problem("Figma 인증 응답을 확인할 수 없어요.",502);
  return token;
}

export function oauthUrl(client: string, redirect: string, state: string, verifier: string) {
  const query = new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:"code",scope:figmaScopes.join(","),
    state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"});
  return "https://www.figma.com/oauth?"+query;
}
export async function startFigma(project: string, user: string) {
  const {client,redirect,local} = config();
  if (new URL(redirect).origin !== local) {
    try {
      const response = await fetch(redirect,{redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(5000)});
      if (response.status !== 204 || response.headers.get("x-lighter-figma-callback") !== "ready") throw new Error();
    } catch {
      throw new Problem("Figma에 등록된 HTTPS 콜백에 연결할 수 없어요. 중계 서버와 터널을 확인해 주세요.",503);
    }
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  await transaction(async (db) => {
    await member(db,project,user,"edit");
    await db.query("DELETE FROM lighter_figma_oauth WHERE user_id=$1 OR expires<now()",[user]);
    await db.query("INSERT INTO lighter_figma_oauth(state_hash,user_id,project_id,verifier,expires) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[hash(state),user,project,seal(verifier,"verifier:"+hash(state))]);
  });
  return oauthUrl(client,redirect,state,verifier);
}

export async function receiveFigma(state: string, code: string) {
  const {redirect,local} = config();
  if (!statePattern.test(state) || !code || code.length>2048) throw new Problem("Figma 인증 요청이 올바르지 않아요.");
  const key = hash(state);
  const {rows:[flow]} = await database().query("UPDATE lighter_figma_oauth SET claimed=true WHERE state_hash=$1 AND NOT claimed AND expires>now() RETURNING verifier",[key]);
  if (!flow) throw new Problem("Figma 인증 요청이 만료되었어요.");
  const token = await exchange("/v1/oauth/token",new URLSearchParams({redirect_uri:redirect,code,grant_type:"authorization_code",code_verifier:unseal(flow.verifier,"verifier:"+key)}));
  if (!token.user_id_string || !token.refresh_token) throw new Problem("Figma 계정을 확인할 수 없어요.");
  await database().query("UPDATE lighter_figma_oauth SET pending=$2,expires=now()+interval '2 minutes' WHERE state_hash=$1",[key,seal(JSON.stringify(token),"pending:"+key)]);
  return new URL("/api/figma/finish?state="+state,local);
}
export async function finishFigma(state: string, user: string) {
  const {local} = config();
  if (!statePattern.test(state)) throw new Problem("Figma 인증 요청이 올바르지 않아요.");
  const key = hash(state);
  return transaction(async (db) => {
    const {rows:[flow]} = await db.query("DELETE FROM lighter_figma_oauth WHERE state_hash=$1 AND user_id=$2 AND pending IS NOT NULL AND expires>now() RETURNING project_id,pending",[key,user]);
    if (!flow) throw new Problem("같은 Lighter 계정으로 연결을 다시 시작해 주세요.");
    await member(db,flow.project_id,user,"edit");
    const token = JSON.parse(unseal(flow.pending,"pending:"+key)) as Required<Token>;
    await db.query("INSERT INTO lighter_figma_connections(user_id,figma_user_id,access_token,refresh_token,expires) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO UPDATE SET figma_user_id=excluded.figma_user_id,access_token=excluded.access_token,refresh_token=excluded.refresh_token,expires=excluded.expires",
      [user,token.user_id_string,seal(token.access_token,"access:"+user),seal(token.refresh_token,"refresh:"+user),new Date(Date.now()+token.expires_in*1000)]);
    return new URL("/projects/"+flow.project_id+"?scan=figma",local);
  });
}

export async function figmaAccess(user: string) {
  config();
  return transaction(async (db) => {
    const {rows:[row]} = await db.query("SELECT access_token,refresh_token,expires FROM lighter_figma_connections WHERE user_id=$1 FOR UPDATE",[user]);
    if (!row) throw new Problem("먼저 자신의 Figma 계정을 연결해 주세요.",401);
    try {
      if (new Date(row.expires).getTime()-Date.now() > 60_000) return unseal(row.access_token,"access:"+user);
      const refresh = unseal(row.refresh_token,"refresh:"+user);
      const token = await exchange("/v1/oauth/refresh",new URLSearchParams({refresh_token:refresh}));
      await db.query("UPDATE lighter_figma_connections SET access_token=$2,refresh_token=$3,expires=$4 WHERE user_id=$1",
        [user,seal(token.access_token,"access:"+user),seal(token.refresh_token??refresh,"refresh:"+user),new Date(Date.now()+token.expires_in*1000)]);
      return token.access_token;
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem("Figma 연결을 사용할 수 없어요. 연결을 해제한 뒤 다시 연결해 주세요.",401);
    }
  });
}

