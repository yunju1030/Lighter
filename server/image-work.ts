import { createHash, randomUUID } from "node:crypto";
import type { FigmaSource } from "../app/figma/types";
import type { PoolClient } from "pg";
import { validRegion, type ImageRegion, type ImageScan } from "../app/images/types";
import { analyzeImage, cropImage, ImageAnalysisError, imageModel, imageRules, prepareImage, reviewStoredFindings } from "./image-analysis.ts";
import { database, transaction } from "./db.ts";
import { getObject, putObject, storageConfigured } from "./objects.ts";
import { id, json, member, Problem } from "./project-access.ts";
import { askStudio } from "./design-ai.ts";
import { imageAnalysisConfigured } from "./openrouter-image.ts";

type RegionReview = { items: ImageScan["findings"]; region: ImageRegion };
type ScanRow = Omit<ImageScan, "stored" | "findings"> & {
  findings: ImageScan["findings"] | RegionReview;
  object_key: string | null;
  content_hash: string;
};
// Older account databases have the JSONB findings column but no dedicated region column.
const columns = "id,name,mime,status,findings,response_model,figma_source,error,retry_allowed,object_key,content_hash,created,to_jsonb(lighter_image_scans)->'region' AS region";
function result(row: ScanRow) {
  const { object_key, content_hash: _hash, findings, ...scan } = row;
  const partial = findings && !Array.isArray(findings) ? findings : undefined;
  return { ...scan, region:partial?.region ?? scan.region, findings: reviewStoredFindings(Array.isArray(findings) ? findings : partial?.items ?? null), stored: Boolean(object_key) };
}
async function scan(db: PoolClient, project: string, scanId: unknown): Promise<ScanRow> {
  const key = id(scanId);
  await db.query("UPDATE lighter_image_scans SET status='failed',error=$3,updated=now() WHERE project_id=$1 AND id=$2 AND status='running' AND updated<now()-interval '3 minutes'", [project,key,"검사 응답을 확인할 수 없어요. 중복 과금을 막기 위해 같은 요청을 다시 전송하지 않아요."]);
  const { rows: [row] } = await db.query<ScanRow>("SELECT " + columns + " FROM lighter_image_scans WHERE project_id=$1 AND id=$2", [project,key]);
  if (!row) throw new Problem("이미지 검사를 찾을 수 없어요.",404);
  return row;
}

async function saveOriginal(project: string, user: string, row: ScanRow, file: File) {
  if (!storageConfigured() || row.object_key || row.status !== "complete") return row;
  const key = project + "/images/" + row.id + "/original";
  try {
    return await transaction(async (db) => {
      await member(db,project,user,"edit");
      const {rows:[current]} = await db.query<ScanRow>("SELECT " + columns + " FROM lighter_image_scans WHERE project_id=$1 AND id=$2 FOR UPDATE",[project,row.id]);
      if (!current || current.object_key || current.status!=="complete") return current ?? row;
      await putObject(key, file, AbortSignal.timeout(12_000));
      const { rows: [saved] } = await db.query<ScanRow>("UPDATE lighter_image_scans SET object_key=$3 WHERE project_id=$1 AND id=$2 RETURNING " + columns,[project,row.id,key]);
      return saved;
    });
  } catch { return row; }
}

export async function handleImageRequest(data: Record<string,unknown>, user: string, figma?: { source:FigmaSource; context:string }) {
  const project = id(data.project);
  if (data.action === "image:advice") {
    const mode = data.mode;
    if ((mode !== "edit" && mode !== "explain") || typeof data.prompt !== "string" || !data.prompt.trim() || data.prompt.length > 700) {
      throw new Problem("AI 요청을 확인해 주세요.");
    }
    const row = await transaction(async (db) => {
      await member(db,project,user,mode === "edit" ? "edit" : "read");
      return scan(db,project,data.scan);
    });
    if (row.status !== "complete" || row.figma_source) throw new Problem("완료된 이미지 분석을 선택해 주세요.");
    const finding = typeof data.item === "number" ? result(row).findings?.[data.item] : undefined;
    if (mode === "edit" && !finding) throw new Problem("수정할 항목을 선택해 주세요.");
    const current = finding?.evidence;
    try {
      const advice = await askStudio({ prompt:data.prompt, mode, frame:row.name, name:finding?.element, text:current,
        evidence:finding ? JSON.stringify(finding).slice(0,2200) : undefined });
      return json({ ...advice,current });
    } catch (error) {
      throw new Problem(error instanceof Error ? error.message : "AI 요청을 완료하지 못했어요.",503);
    }
  }
  if (data.action === "image:list") {
    return transaction(async (db) => {
      await member(db,project,user);
      const { rows } = await db.query("SELECT id,name,mime,status,created,figma_source,object_key IS NOT NULL AS stored FROM lighter_image_scans WHERE project_id=$1 ORDER BY created DESC LIMIT 100",[project]);
      return json(rows);
    });
  }
  if (data.action === "image:status" || data.action === "image:original") {
    const row = await transaction(async (db) => {
      await member(db,project,user);
      return scan(db,project,data.scan);
    });
    if (data.action === "image:status") return json(result(row));
    if (!row.object_key) throw new Problem("저장된 이미지 원본이 없어요.",404);
    const blob = await getObject(row.object_key);
    return new Response(blob, { headers: { "Cache-Control": "private, no-store", "Content-Type": row.mime, "X-Content-Type-Options": "nosniff" } });
  }
  if (data.action !== "image:start" && data.action !== "image:retry" && data.action !== "image:save") throw new Problem("지원하지 않는 요청이에요.");
  await transaction(async (db) => { await member(db,project,user,"edit"); });
  if (!(data.file instanceof File)) throw new Problem("PNG, JPG 또는 WebP 이미지 파일을 선택해 주세요.");
  let prepared: Awaited<ReturnType<typeof prepareImage>>;
  try { prepared = await prepareImage(data.file); }
  catch (error) { throw new Problem(error instanceof Error ? error.message : "이미지를 읽을 수 없어요."); }

  if (data.action === "image:save") {
    if (!storageConfigured()) throw new Problem("비공개 파일 저장소 설정이 필요해요.",503);
    const prior = await transaction(async (db) => {
      await member(db,project,user,"edit");
      return scan(db,project,data.scan);
    });
    if (prior.content_hash !== prepared.hash || prior.status !== "complete") throw new Problem("검사에 사용한 원본 이미지인지 확인해 주세요.");
    const saved = await saveOriginal(project,user,prior,prepared.original);
    if (!saved.object_key) throw new Problem("원본을 저장하지 못했어요. 저장소 연결을 확인하고 다시 시도해 주세요.",503);
    return json(result(saved));
  }

  const rules = await imageRules();
  let region: ImageRegion | null = null;
  if (typeof data.region === "string" && !figma) {
    try {
      region = JSON.parse(data.region);
      if (!region || !validRegion(region)) throw new Error();
      region = { x: region.x, y: region.y, width: region.width, height: region.height };
    } catch {
      throw new Problem("이미지 안에서 분석할 영역을 선택해 주세요.");
    }
    rules.hash = createHash("sha256").update(JSON.stringify([rules.hash, region])).digest("hex");
  }
  if (figma) {
    const nodes = JSON.parse(figma.context) as { id: string; links: { to: string }[] }[];
    rules.figmaNodes = new Map(nodes.map(node => [node.id, new Set(node.links.map(link => link.to))]));
    rules.prompt += "\n이 입력은 Figma 시안입니다. 근거 레이어가 일치하면 nodeId에 제공된 ID를, 실제 프로토타입 연결을 확인했으면 prototypeDestination에 해당 연결 목적지 ID를 적으세요. 확인하지 못한 값은 빈 문자열로 남기세요. 이 구조는 실제 서비스 동작의 증거가 아닙니다.\n" + figma.context;
    rules.hash = createHash("sha256").update(JSON.stringify([rules.hash,figma.source.fileKey,figma.source.nodeId,figma.source.version,rules.prompt])).digest("hex");
  }
  const model = imageModel();
  const claim = await transaction(async (db) => {
    await member(db,project,user,"edit");
    if (data.action === "image:retry") {
      const prior = await scan(db,project,data.scan);
      if (prior.content_hash !== prepared.hash) throw new Problem("같은 원본 이미지로 다시 시도해 주세요.");
      if (!(prior.status === "failed" && prior.retry_allowed)) return { row: prior, claimed: false };
      if (!imageAnalysisConfigured()) throw new Problem("서버에 OPENROUTER_API_KEY를 설정해 주세요.",503);
      const { rows: [changed] } = await db.query<ScanRow>(
        "UPDATE lighter_image_scans SET status='running',updated=now(),error=NULL,retry_allowed=false WHERE project_id=$1 AND id=$2 AND status='failed' AND retry_allowed AND model=$3 AND rules_hash=$4 RETURNING " + columns,
        [project,prior.id,model,rules.hash],
      );
      if (changed) return { row: changed, claimed: true };
      const current = await scan(db,project,prior.id);
      if (current.status === "failed" && current.retry_allowed) throw new Problem("모델 또는 검사 기준이 바뀌었어요. 프로젝트의 이미지 검사에서 다시 시작해 주세요.",409);
      return { row: current, claimed: false };
    }
    if (!imageAnalysisConfigured()) throw new Problem("서버에 OPENROUTER_API_KEY를 설정해 주세요.",503);
    const { rows: [created] } = await db.query<ScanRow>(
      "INSERT INTO lighter_image_scans(id,project_id,author_id,content_hash,model,rules_hash,name,mime,status,figma_source,findings) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'running',$9::jsonb,$10::jsonb) ON CONFLICT(project_id,content_hash,model,rules_hash) DO NOTHING RETURNING " + columns,
      [randomUUID(),project,user,prepared.hash,model,rules.hash,prepared.original.name.slice(0,255),prepared.mime,figma ? JSON.stringify(figma.source) : null,region ? JSON.stringify({region,items:null}) : null],
    );
    if (created) return { row: created, claimed: true };
    const { rows: [existing] } = await db.query("SELECT id FROM lighter_image_scans WHERE project_id=$1 AND content_hash=$2 AND model=$3 AND rules_hash=$4",[project,prepared.hash,model,rules.hash]);
    return { row: await scan(db,project,existing.id), claimed: false };
  });

  let row = claim.row;
  if (claim.claimed) {
    let analysis;
    try {
      const crop = region ? await cropImage(prepared.image, region) : undefined;
      analysis = await analyzeImage(crop?.image ?? prepared.image, model, rules);
      const inputVersion = figma?.source.version ?? prepared.hash;
      analysis.findings = analysis.findings.map((finding) => ({ ...finding, ...crop?.toOriginal(finding), inputVersion }));
    } catch (cause) {
      const error = cause instanceof ImageAnalysisError ? cause : new ImageAnalysisError("이미지 검사를 완료하지 못했어요.");
      const { rows: [failed] } = await database().query<ScanRow>("UPDATE lighter_image_scans SET status='failed',error=$2,retry_allowed=$3,updated=now() WHERE id=$1 RETURNING " + columns, [row.id,error.message,error.retryAllowed]);
      return json(result(failed));
    }
    const findings = region ? { region, items:analysis.findings } : analysis.findings;
    const { rows: [done] } = await database().query<ScanRow>("UPDATE lighter_image_scans SET status='complete',findings=$2::jsonb,response_model=$3,updated=now() WHERE id=$1 RETURNING " + columns,[row.id,JSON.stringify(findings),analysis.responseModel]);
    row = done;
  }
  if (row.status === "complete") row = await saveOriginal(project,user,row,prepared.original);
  return json(result(row),row.status === "running" ? 202 : 200);
}

