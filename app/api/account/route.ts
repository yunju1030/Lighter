import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { openSite, readPage, type AppliedChanges } from "../../website/archive";
import { htmlTargets } from "../../website/edit";
import { inspectPage } from "../../website/inspection";
import { exportSite } from "../../website/export";
import { auth, authConfigured, googleConfigured, validAccountId } from "../../../server/auth";
import { database, transaction } from "../../../server/db";
import { getObject, putObject, storageConfigured } from "../../../server/objects";

import { id, json, member, Problem } from "../../../server/project-access";
import { handleImageRequest } from "../../../server/image-work";
import { handleFigma } from "../../../server/figma-work";
import { handleDesign } from "../../../server/design-work";
import { imageAnalysisConfigured } from "../../../server/openrouter-image";
import { deleteInspection, deleteProject } from "../../../server/project-delete";

export const runtime = "nodejs";
function string(value: unknown, max: number, required = true) {
  if (typeof value !== "string" || value.length > max || required && !value.trim()) throw new Problem("입력 내용을 확인해 주세요.");
  return value;
}
function hash(token: string) { return createHash("sha256").update(token).digest("hex"); }
async function input(request: Request, multipart: boolean) {
  const limit = multipart ? 22 * 1024 * 1024 : 128 * 1024;
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw new Problem("요청 용량이 너무 커요.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Problem("요청 내용을 확인해 주세요.");
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw new Problem("요청 용량이 너무 커요.", 413);
      }
      chunks.push(new Uint8Array(value).buffer);
    }
  } finally { reader.releaseLock(); }
  try {
    const response = new Response(new Blob(chunks), { headers: { "Content-Type": request.headers.get("content-type") ?? "" } });
    const data: unknown = multipart ? Object.fromEntries(await response.formData()) : await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Not an object");
    return data as Record<string, unknown>;
  } catch { throw new Problem("요청 내용을 확인해 주세요."); }
}
async function user() {
  if (!authConfigured()) return null;
  const session = await auth();
  const value = session?.user as { id?: string; name?: string | null; email?: string | null } | undefined;
  return value?.id && validAccountId(value.id) ? { id: value.id, name: value.name, email:value.email } : null;
}

export async function GET() {
  let ready = false;
  let password = false;
  if (process.env.DATABASE_URL) {
    try {
      const { rows:[state] } = await database().query("SELECT to_regclass('lighter_members') IS NOT NULL AS ready, to_regclass('lighter_password_accounts') IS NOT NULL AS password");
      ready = Boolean(state?.ready);
      password = authConfigured() && Boolean(state?.password);
    } catch { /* status only */ }
  }
  const current = await user().catch(() => null);
  return json({ google:googleConfigured(), password, database: ready, storage: storageConfigured(), imageAnalysis: imageAnalysisConfigured(), account: current ? { name: current.name ?? "LIGHTER 사용자", email:current.email ?? null } : null });
}

async function file(db: PoolClient, project: string, fileId: unknown, lock = false) {
  const { rows: [row] } = await db.query("SELECT * FROM lighter_files WHERE project_id=$1 AND id=$2" + (lock ? " FOR UPDATE" : ""), [project, id(fileId)]);
  if (!row) throw new Problem("파일을 찾을 수 없어요.", 404);
  return row;
}
function privateStorage() {
  if (!storageConfigured()) throw new Problem("비공개 파일 저장소 설정이 필요해요.", 503);
}
function conflict() { return new Problem("다른 사람이 먼저 수정했어요. 최신 버전을 불러온 뒤 다시 적용해 주세요.", 409); }
async function original(db: PoolClient, row: { id: string; name: string }) {
  const { rows: [version] } = await db.query("SELECT object_key FROM lighter_versions WHERE file_id=$1 AND revision=0", [row.id]);
  if (!version) throw new Problem("원본 파일이 없어요.", 404);
  const blob = await getObject(version.object_key);
  return { blob, bundle: await openSite(new File([blob], row.name)) };
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    const configuredOrigin = process.env.AUTH_URL ? new URL(process.env.AUTH_URL).origin : undefined;
    if (!origin || origin !== (configuredOrigin ?? new URL(request.url).origin)) throw new Problem("요청 출처를 확인할 수 없어요.", 403);
    const current = await user();
    if (!current) throw new Problem("Google 로그인 후 이용해 주세요.", 401);
    if (!process.env.DATABASE_URL) throw new Problem("데이터베이스 설정이 필요해요.", 503);
    const data = await input(request, Boolean(request.headers.get("content-type")?.startsWith("multipart/form-data")));
    if (data.action === "project:delete") return json(await deleteProject(id(data.project),current.id));
    if (data.action === "inspection:delete") {
      if (data.kind!=="image" && data.kind!=="website") throw new Problem("삭제할 검사 유형을 선택해 주세요.");
      return json(await deleteInspection(id(data.project),current.id,id(data.target),data.kind));
    }
    if (typeof data.action === "string" && data.action.startsWith("design:")) return await handleDesign(data,current.id);
    if (typeof data.action === "string" && data.action.startsWith("figma:")) return await handleFigma(data,current.id);
    if (typeof data.action === "string" && data.action.startsWith("image:")) {
      try {
        return await handleImageRequest(data,current.id);
      } catch (error) {
        if (error instanceof Problem) throw error;
        const { code, constraint } = error as { code?: string; constraint?: string };
        console.error("[LIGHTER image]", typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "unknown");
        if (code === "23514" && constraint === "lighter_image_scans_mime_check") {
          throw new Problem("현재 계정 저장소는 WebP를 지원하지 않아요. PNG 또는 JPG로 변환해 다시 올려 주세요.",422);
        }
        throw new Problem("이미지 분석 상태를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",503);
      }
    }
    return await transaction(async (db) => {
      if (data.action === "projects") {
        const { rows } = await db.query("SELECT p.id,p.name,p.description,p.type,p.created,m.role FROM lighter_projects p JOIN lighter_members m ON p.id=m.project_id WHERE m.user_id=$1 ORDER BY p.created DESC", [current.id]);
        return json(rows);
      }
      if (data.action === "create") {
        const name = string(data.name, 80).trim();
        const description = string(data.description, 500, false).trim();
        if (data.type !== "개인" && data.type !== "팀") throw new Problem("프로젝트 유형을 선택해 주세요.");
        const project = id(data.key);
        const { rows: [created] } = await db.query(
          "INSERT INTO lighter_projects(id,owner_id,name,description,type,import_key) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id,import_key) DO UPDATE SET import_key=excluded.import_key RETURNING id",
          [randomUUID(), current.id, name, description, data.type, project],
        );
        await db.query("INSERT INTO lighter_members(project_id,user_id,role) VALUES($1,$2,'owner') ON CONFLICT DO NOTHING", [created.id,current.id]);
        return json(created);
      }
      if (data.action === "accept") {
        const token = string(data.token, 100);
        const { rows: [invite] } = await db.query("SELECT * FROM lighter_invites WHERE token_hash=$1 AND expires>now() FOR UPDATE", [hash(token)]);
        if (!invite || invite.accepted_by && invite.accepted_by !== current.id) throw new Problem("초대가 만료되었거나 이미 사용됐어요.", 404);
        const added = await db.query("INSERT INTO lighter_members(project_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", [invite.project_id,current.id,invite.role]);
        if (added.rowCount) await db.query("UPDATE lighter_invites SET accepted_by=$2 WHERE token_hash=$1", [hash(token),current.id]);
        return json({ id: invite.project_id });
      }

      const project = id(data.project);
      const permission = await member(db, project, current.id,
        ["invite","members","role"].includes(String(data.action)) ? "owner" : ["upload","change","message"].includes(String(data.action)) ? "edit" : "read");
      if (data.action === "works") {
        const { rows } = await db.query("SELECT id,name,entry,created,revision FROM lighter_files WHERE project_id=$1 ORDER BY created DESC", [project]);
        return json(rows);
      }
      if (data.action === "invite") {
        if (permission.type !== "팀" || data.role !== "editor" && data.role !== "viewer") throw new Problem("팀 프로젝트의 초대 권한을 선택해 주세요.");
        const token = randomBytes(32).toString("base64url");
        await db.query("INSERT INTO lighter_invites(token_hash,project_id,role,expires) VALUES($1,$2,$3,now()+interval '7 days')", [hash(token),project,data.role]);
        return json({ path: "/invite/" + token });
      }
      if (data.action === "members" || data.action === "role") {
        if (permission.type !== "팀") throw new Problem("팀 프로젝트의 권한을 확인해 주세요.");
        if (data.action === "role") {
          if (data.role !== "editor" && data.role !== "viewer") throw new Problem("보기 또는 편집 권한을 선택해 주세요.");
          const result = await db.query("UPDATE lighter_members SET role=$3 WHERE project_id=$1 AND user_id=$2 AND role <> 'owner'", [project,string(data.member,300),data.role]);
          if (!result.rowCount) throw new Problem("변경할 수 있는 팀원을 찾을 수 없어요.",404);
        }
        return json((await db.query("SELECT m.user_id AS id,m.role,coalesce(u.name,'Google 사용자') AS name FROM lighter_members m JOIN lighter_users u ON u.id=m.user_id WHERE m.project_id=$1 AND m.role <> 'owner' ORDER BY name,m.user_id", [project])).rows);
      }
      if (data.action === "upload") {
        privateStorage();
        const blob = data.file;
        if (!(blob instanceof File) || blob.size > 20 * 1024 * 1024) throw new Problem("20MB 이하의 파일을 선택해 주세요.");
        const key = id(data.key);
        const name = string(data.name, 255);
        const entry = string(data.entry, 1000);
        const bundle = await openSite(new File([blob], name)).catch(() => { throw new Problem("HTML 또는 정적 ZIP을 읽을 수 없어요."); });
        if (!bundle.pages.includes(entry)) throw new Problem("진입 페이지를 확인해 주세요.");
        const results = bundle.pages.map((page) => {
          try { return { page, ...inspectPage(readPage(bundle, page)) }; }
          catch { return { page, findings: [], limitation: "지원하지 않는 HTML입니다." }; }
        });
        if (results.find((item) => item.page === entry)?.limitation) throw new Problem("진입 페이지는 정적 검사 범위를 벗어나요.");
        const { rows } = await db.query("INSERT INTO lighter_files(id,project_id,import_key,uploader_id,name,entry) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(project_id,import_key) DO NOTHING RETURNING id", [randomUUID(),project,key,current.id,name,entry]);
        if (!rows.length) return json((await db.query("SELECT id FROM lighter_files WHERE project_id=$1 AND import_key=$2", [project,key])).rows[0]);
        const fileId = rows[0].id;
        const objectKey = project + "/" + fileId + "/" + randomUUID();
        await putObject(objectKey, blob);
        await db.query("INSERT INTO lighter_versions(file_id,revision,object_key,author_id) VALUES($1,0,$2,$3)", [fileId,objectKey,current.id]);
        await db.query("INSERT INTO lighter_inspections(file_id,results) VALUES($1,$2::jsonb)", [fileId,JSON.stringify(results)]);
        await db.query("INSERT INTO lighter_changes(file_id,revision,applied) VALUES($1,0,'{}')", [fileId]);
        if (typeof data.importChanges === "string") {
          if (data.importChanges.length > 100_000) throw new Problem("로컬 변경 내역이 너무 커요.");
          const requested: unknown = JSON.parse(data.importChanges);
          if (!requested || typeof requested !== "object" || Array.isArray(requested)) throw new Problem("로컬 변경 내역을 읽을 수 없어요.");
          const applied: AppliedChanges = Object.create(null);
          for (const [page,values] of Object.entries(requested)) {
            const findings = results.find((item) => item.page === page)?.findings;
            if (!Array.isArray(values) || !findings || values.some((value) => !findings.some((finding) => finding.patch && finding.id === value))) throw new Problem("현재 검사 기준에서 적용할 수 없는 로컬 변경이 있어요.");
            if (values.length) applied[page] = [...new Set<string>(values)];
          }
          if (Object.keys(applied).length) {
            const key = project + "/" + fileId + "/" + randomUUID();
            await putObject(key, exportSite(bundle, applied));
            await db.query("INSERT INTO lighter_versions(file_id,revision,object_key,author_id) VALUES($1,1,$2,$3)", [fileId,key,current.id]);
            await db.query("INSERT INTO lighter_changes(file_id,revision,applied) VALUES($1,1,$2::jsonb)", [fileId,JSON.stringify(applied)]);
            await db.query("UPDATE lighter_files SET revision=1 WHERE id=$1", [fileId]);
          }
        }
        return json({ id: fileId });
      }
      if (data.action === "message:anchors") {
        const scoped = await file(db, project, data.file);
        const page = string(data.page, 1000);
        const { rows } = await db.query<{ finding: string }>(
          "SELECT DISTINCT finding FROM lighter_messages WHERE project_id=$1 AND file_id=$2 AND page=$3 AND finding ~ '^element:[0-9]{1,7}$' ORDER BY finding LIMIT 100",
          [project, scoped.id, page],
        );
        return json(rows.map(row => row.finding.slice("element:".length)));
      }
      if (data.action === "messages" || data.action === "message") {
        const scoped = data.file ? await file(db, project, data.file) : null;
        const page = scoped ? string(data.page, 1000) : null;
        const finding = scoped && data.finding !== undefined ? string(data.finding, 100) : null;
        const anchored = finding && /^element:[0-9]{1,7}$/.test(finding);
        if (scoped) {
          const { rows: [inspection] } = await db.query("SELECT results FROM lighter_inspections WHERE file_id=$1", [scoped.id]);
          if (!inspection?.results.some((item: { page: string; findings: { id: string }[] }) => item.page === page && (finding === null || anchored || item.findings.some((item) => item.id === finding)))) throw new Problem("발견 항목을 찾을 수 없어요.", 404);
        } else if (permission.type !== "팀") throw new Problem("팀 프로젝트에서 대화할 수 있어요.");
        if (data.action === "message") {
          if (scoped && anchored && page && finding) {
            const { bundle } = await original(db, scoped);
            const offset = finding.slice("element:".length);
            if (!htmlTargets(readPage(bundle, page)).targets.some(element => element.id === offset)) {
              throw new Problem("댓글을 달 요소를 찾을 수 없어요.", 404);
            }
          }
          await db.query("INSERT INTO lighter_messages(id,project_id,author_id,file_id,page,finding,body) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING",
            [id(data.key),project,current.id,scoped?.id ?? null,page,finding,string(data.body,2000).trim()]);
        }
        const { rows } = await db.query("SELECT msg.id,coalesce(u.name,'Google 사용자') AS author,msg.body,msg.created FROM lighter_messages msg JOIN lighter_users u ON u.id=msg.author_id WHERE msg.project_id=$1 AND msg.file_id IS NOT DISTINCT FROM $2::uuid AND msg.page IS NOT DISTINCT FROM $3::text AND msg.finding IS NOT DISTINCT FROM $4::text ORDER BY msg.created DESC LIMIT 100", [project,scoped?.id ?? null,page,finding]);
        return json(rows.reverse());
      }

      if (!["work","download","change"].includes(String(data.action))) throw new Problem("지원하지 않는 요청이에요.");
      privateStorage();
      const row = await file(db, project, data.file, data.action === "change");
      if (data.action === "download") {
        const rev = data.original === true ? 0 : row.revision;
        const { rows: [version] } = await db.query("SELECT object_key FROM lighter_versions WHERE file_id=$1 AND revision=$2", [row.id,rev]);
        if (!version) throw new Problem("파일 버전이 없어요.", 404);
        const blob = await getObject(version.object_key);
        return new Response(blob, { headers: { "Cache-Control": "no-store", "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff" } });
      }
      const { rows: [changes] } = await db.query("SELECT applied FROM lighter_changes WHERE file_id=$1 AND revision=$2", [row.id,row.revision]);
      if (data.action === "work") {
        return json({ id: row.id, name: row.name, entry: row.entry, created: row.created, projectId: project, revision: row.revision, applied: changes.applied, role: permission.role });
      }
      if (data.revision !== row.revision) throw conflict();
      if (typeof data.apply !== "boolean") throw new Problem("수정 상태를 확인해 주세요.");
      const page = string(data.page, 1000);
      const finding = string(data.finding, 100);
      const { bundle } = await original(db, row);
      const target = inspectPage(readPage(bundle,page)).findings.find((item) => item.id === finding);
      if (!target?.patch) throw new Problem("적용할 수 없는 항목이에요.");
      const applied: AppliedChanges = changes.applied;
      const items = new Set(Object.hasOwn(applied,page) ? applied[page] : []);
      if (data.apply) items.add(finding); else items.delete(finding);
      const updated = { ...applied, [page]: [...items] };
      const revision = row.revision + 1;
      const objectKey = project + "/" + row.id + "/" + randomUUID();
      await putObject(objectKey, exportSite(bundle, updated));
      await db.query("INSERT INTO lighter_versions(file_id,revision,object_key,author_id) VALUES($1,$2,$3,$4)", [row.id,revision,objectKey,current.id]);
      await db.query("INSERT INTO lighter_changes(file_id,revision,applied) VALUES($1,$2,$3::jsonb)", [row.id,revision,JSON.stringify(updated)]);
      await db.query("UPDATE lighter_files SET revision=$2 WHERE id=$1", [row.id,revision]);
      return json({ applied: updated, revision });
    });
  } catch (error) {
    return error instanceof Problem ? json({ error: error.message, retryAt: error.retryAt }, error.status) : json({ error: "계정 저장 요청을 완료하지 못했어요. 연결을 확인하고 다시 시도해 주세요." }, 503);
  }
}





