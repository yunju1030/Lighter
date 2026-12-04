import sharp from "sharp";
import { transaction } from "./db.ts";
import { id,json,member,Problem } from "./project-access.ts";
import { createHash } from "node:crypto";
import { readFile,writeFile,stat,mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { figmaAccess } from "./figma-auth.ts";
import { getFrame,renderFrameSvg } from "./figma-api.ts";
import { prepareFigmaCanvas,renderFigmaCanvas } from "./design-figma.ts";
import { getObject } from "./objects.ts";
import { openSite,readPage } from "../app/website/archive.ts";
import { askStudio } from "./design-ai.ts";
import { reviewStoredFindings } from "./image-analysis.ts";
import { htmlTargets,editHtml } from "../app/website/edit.ts";
import { readEdits,type Edits } from "../app/editor/edits.ts";
import type { FigmaSource } from "../app/figma/types";

const cache=new Map<string,{until:number;canvas:ReturnType<typeof prepareFigmaCanvas>}>();
const ttl=2*60*60_000;
const diskPath=(key:string)=>join(tmpdir(),"lighter-private-design",createHash("sha256").update(key).digest("hex")+".json");
type Asset={frame:Awaited<ReturnType<typeof getFrame>>["frame"];outline:string;live:string};
async function readDevAsset(key:string):Promise<Asset|undefined>{
  if(process.env.NODE_ENV!=="development")return;
  try{
    const file=diskPath(key),info=await stat(file);
    if(info.size>32*1024*1024||Date.now()-info.mtimeMs>ttl)return;
    return JSON.parse(await readFile(file,"utf8"));
  }catch{return;}
}
async function writeDevAsset(key:string,asset:Asset){
  if(process.env.NODE_ENV!=="development")return;
  try{
    await mkdir(join(tmpdir(),"lighter-private-design"),{recursive:true,mode:0o700});
    await writeFile(diskPath(key),JSON.stringify(asset),{mode:0o600});
  }catch{/* The in-process cache still works. */}
}
async function figmaCanvas(user:string,source:FigmaSource){
  if(!source.version)throw new Problem("이 결과에는 Figma 버전이 없어요. 프레임을 다시 검사해 주세요.",409);
  const token=await figmaAccess(user);
  const key=JSON.stringify([user,source.fileKey,source.nodeId,source.version]);
  const hit=cache.get(key);
  if(hit&&hit.until>Date.now())return hit.canvas;
  const version=source.version;
  let asset=await readDevAsset(key);
  if(!asset){
    const frame=await getFrame(token,source.fileKey,source.nodeId,version);
    if(frame.version!==version)throw new Problem("검사에 사용한 Figma 버전을 확인할 수 없어요. 다른 버전에 수정본을 적용하지 않았어요.",409);
    const [outline,live]=await Promise.all([renderFrameSvg(token,source.fileKey,source.nodeId,version,true),renderFrameSvg(token,source.fileKey,source.nodeId,version,false)]);
    asset={frame:frame.frame,outline,live};
    await writeDevAsset(key,asset);
  }
  if(asset.frame.id!==source.nodeId)throw new Problem("저장된 Figma 프레임이 검사 결과와 일치하지 않아요.",409);
  const canvas=prepareFigmaCanvas(asset.frame,asset.outline,asset.live);
  cache.delete(key);cache.set(key,{until:Date.now()+240_000,canvas});
  while(cache.size>4)cache.delete(cache.keys().next().value!);
  return canvas;
}

export async function handleDesign(data:Record<string,unknown>,user:string){
  const project=id(data.project);
  if(data.action==="design:workspace")return transaction(async db=>{
    const access=await member(db,project,user);
    const result=await db.query(`SELECT id,name,'html' AS kind,created FROM lighter_files WHERE project_id=$1
      UNION ALL SELECT id,coalesce(figma_source->>'frameName',name),CASE WHEN figma_source IS NULL THEN 'image' ELSE 'figma' END,created
      FROM lighter_image_scans WHERE project_id=$1 AND status='complete' ORDER BY created DESC`,[project]);
    return json({screens:result.rows,canEdit:access.role!=="viewer"});
  });
  const target=id(data.target);
  const kind=data.kind;
  if(kind!=="html"&&kind!=="figma")throw new Problem("지원하는 디자인 작업을 선택해 주세요.");
  const info=await transaction(async db=>{
    const access=await member(db,project,user,data.action==="design:save"?"edit":"read");
    const query=kind==="figma"
      ?"SELECT figma_source,findings FROM lighter_image_scans WHERE id=$1 AND project_id=$2 AND status='complete' AND figma_source IS NOT NULL"
      :"SELECT f.name,v.object_key FROM lighter_files f JOIN lighter_versions v ON v.file_id=f.id AND v.revision=0 WHERE f.id=$1 AND f.project_id=$2";
    const {rows:[asset]}=await db.query(query,[target,project]);
    if(!asset)throw new Problem("디자인 작업을 찾을 수 없어요.",404);
    const {rows:[saved]}=await db.query("SELECT revision,edits FROM lighter_design_versions WHERE project_id=$1 AND target=$2 AND kind=$3 ORDER BY revision DESC LIMIT 1",[project,target,kind]);
    return {asset,saved:saved??{revision:0,edits:{}},canEdit:access.role!=="viewer"};
  });
  if (data.action === "design:history") return transaction(async db => {
    await member(db, project, user);
    const { rows } = await db.query(
      "SELECT v.revision,v.created,u.name AS author FROM lighter_design_versions v JOIN lighter_users u ON u.id=v.author_id WHERE v.project_id=$1 AND v.target=$2 AND v.kind=$3 ORDER BY revision DESC LIMIT 25",
      [project, target, kind],
    );
    return json(rows);
  });
  if(data.action==="design:load")return json({...info.saved,canEdit:info.canEdit});
  if(data.action==="design:catalog"&&kind==="figma"){
    const source=info.asset.figma_source as FigmaSource;
    const canvas=await figmaCanvas(user,source);
    return json({name:source.frameName,layers:canvas.layers,canEdit:info.canEdit});
  }
  if(data.action==="design:ai"){
    const mode=data.mode;
    if((mode!=="edit"&&mode!=="explain")||typeof data.prompt!=="string"||!data.prompt.trim()||data.prompt.length>700)throw new Problem("AI 요청을 확인해 주세요.");
    if(mode==="edit"&&!info.canEdit)throw new Problem("편집 권한이 필요해요.",403);
    const node=typeof data.node==="string"?data.node:undefined;
    let frame:string,name:string|undefined,text:string|undefined,evidence:string|undefined;
    if(kind==="figma"){
      const source=info.asset.figma_source as FigmaSource;
      frame=source.frameName;
      const canvas=await figmaCanvas(user,source);
      const layer=canvas.layers.find(l=>l.id===node);
      name=layer?.name;
      text=mode==="edit"&&!layer?.editable?undefined:layer?.text;
      const findings=reviewStoredFindings(info.asset.findings??[])??[];
      const issue=typeof data.item==="number"?findings[data.item]:undefined;
      const related=issue??findings.find((f:{evidence?:string})=>typeof f.evidence==="string"&&text&&f.evidence.includes(text));
      evidence=related?.evidence?JSON.stringify({evidence:related.evidence,verification:related.verification}).slice(0,1200):
        !node?canvas.layers.filter(l=>l.text).slice(0,25).map(l=>l.text).join(" | ").slice(0,1600):undefined;
    }else{
      frame=String(data.page??info.asset.name);
      const file=await getObject(info.asset.object_key);
      const bundle=await openSite(new File([file],info.asset.name));
      const page=readPage(bundle,frame);
      const targets=htmlTargets(page).targets;
      const hit=targets.find(n=>n.id===node);
      name=hit?.name;text=hit?.part?.value.trim();
      if(!node)evidence=targets.flatMap(n=>n.part?.value.trim()??[]).slice(0,25).join(" | ").slice(0,1600);
    }
    if(text!==undefined&&typeof data.current==="string"&&data.current.length<=500)text=data.current;
    try{
      const advice=await askStudio({prompt:data.prompt,mode,frame,name,text,evidence});
      if(advice.proposal&&kind==="figma"&&node){
        try{await renderFigmaCanvas(await figmaCanvas(user,info.asset.figma_source),{[node]:{text:advice.proposal.text}});}
        catch{return json({explanation:advice.explanation+" 제안 문구는 원본 레이어에 맞지 않아 미리보기 수정안으로 제공하지 않았어요."});}
      }
      return json({...advice,current:text});
    }catch(error){throw new Problem(error instanceof Error?error.message:"AI 요청을 완료하지 못했어요.",503);}
  }
  if(data.action!=="design:save"&&data.action!=="design:render")throw new Problem("지원하지 않는 디자인 요청이에요.");
  let edits:Edits;
  try{edits=readEdits(data.thumbnail===true&&data.edits===undefined?info.saved.edits:data.edits);}catch(error){throw new Problem((error as Error).message);}
  try{
    if(kind==="figma"){
      if(Object.keys(edits).some(key=>key!=="frame"))throw new Error("Figma 프레임을 확인해 주세요.");
      const canvas=await figmaCanvas(user,info.asset.figma_source);
      const result=await renderFigmaCanvas(canvas,edits.frame??{});
      if(data.action==="design:render"){
        const png=data.thumbnail===true?await sharp(result.png).resize({width:220,height:170,fit:"inside",withoutEnlargement:true}).png().toBuffer():result.png;
        return json({png:png.toString("base64"),boxes:result.boxes});
      }
    }else{
      if(data.action!=="design:save")throw new Error("HTML 작업을 확인해 주세요.");
      const blob=await getObject(info.asset.object_key);
      const bundle=await openSite(new File([blob],info.asset.name));
      for(const [page,nodes]of Object.entries(edits))editHtml(readPage(bundle,page),nodes);
    }
  }catch(error){
    if(error instanceof Problem)throw error;
    throw new Problem(error instanceof Error ? error.message : "미리보기를 만들 수 없어요.",422);
  }
  return transaction(async db=>{
    await member(db,project,user,"edit");
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[project+":"+target+":"+kind]);
    const {rows:[latest]}=await db.query("SELECT max(revision) AS revision FROM lighter_design_versions WHERE project_id=$1 AND target=$2 AND kind=$3",[project,target,kind]);
    const revision=latest.revision??0;
    if(data.revision!==revision)throw new Problem("다른 세션에서 저장했어요. 최신 수정본을 다시 열어 주세요.",409);
    await db.query("INSERT INTO lighter_design_versions(project_id,target,kind,revision,edits,author_id) VALUES($1,$2,$3,$4,$5::jsonb,$6)",[project,target,kind,revision+1,JSON.stringify(edits),user]);
    return json({revision:revision+1,edits});
  });
}


