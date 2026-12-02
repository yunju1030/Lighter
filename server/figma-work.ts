import { recentRequests } from "../app/figma/recent";
import { createHash, randomUUID } from "node:crypto";
import type { FigmaSource } from "../app/figma/types";
import type { ImageFinding } from "../app/images/types";
import { transaction, database } from "./db";
import { figmaAccess, figmaConfig, seal, startFigma, unseal } from "./figma-auth";
import { figmaRequest, figmaSource, frameContext, getFrame, listFrames, normalizeNode, parseFigmaLink, renderFrame, verifiedTextAnchor } from "./figma-api";
import { handleImageRequest } from "./image-work";
import { reviewStoredFindings } from "./image-analysis";
import { id, json, member, Problem } from "./project-access";

type Preview = { file:File; source:FigmaSource; context:string; hash:string };
const previews=recentRequests<Preview>(8,180_000);
const frames=recentRequests<Awaited<ReturnType<typeof getFrame>>>(24,180_000);

async function comment(data:Record<string,unknown>,user:string,project:string,token:string) {
  const scan=id(data.scan);
  const {rows:[row]}=await database().query<{figma_source:FigmaSource|null;findings:ImageFinding[]|null}>(
    "SELECT figma_source,findings FROM lighter_image_scans WHERE project_id=$1 AND id=$2 AND status='complete'",[project,scan]);
  const source=row?.figma_source;
  if(!source)throw new Problem("Figma 검사 결과를 찾을 수 없어요.",404);
  const index=data.item;
  const message=typeof data.message==="string"?data.message.trim():"";
  if(!message||message.length>2000)throw new Problem("댓글 내용을 입력해 주세요.");
  const digest=createHash("sha256").update(message).digest("hex");
  const binding="comment:"+user+":"+project+":"+scan;
  let approved:{key:string;digest:string;item:unknown;pin:boolean;expires:number}|undefined;
  if(data.action==="figma:comment"){
    try{
      if(typeof data.proof!=="string"||data.proof.length>1024||data.confirm!==true)throw new Error();
      approved=JSON.parse(unseal(data.proof,binding));
      if(!approved||approved.expires<Date.now()||approved.digest!==digest||approved.item!==(index??null)||approved.pin!==data.pin)throw new Error();
    }catch{throw new Problem("댓글 내용을 다시 미리보기한 뒤 전송해 주세요.");}
  }
  const finding=typeof index==="number"&&Number.isInteger(index)?reviewStoredFindings(row.findings)?.[index]:undefined;
  let anchor:ReturnType<typeof verifiedTextAnchor>;
  if(finding&&source.version&&(data.action==="figma:comment-target"||data.pin===true)){
    const current=await getFrame(token,source.fileKey,source.nodeId);
    if(current.version===source.version)anchor=verifiedTextAnchor(current.frame,finding.paidOptionEvidence??finding.evidence);
  }
  if(data.action==="figma:comment-target"){
    const pin=Boolean(anchor);
    return json({anchored:pin,proof:seal(JSON.stringify({key:randomUUID(),digest,item:index??null,pin,expires:Date.now()+5*60_000}),binding)});
  }
  if(data.pin===true&&!anchor)throw new Problem("Figma 위치를 다시 확인할 수 없어요. 미리보기를 다시 열어 주세요.",409);
  const key=id(approved?.key);
  const claim=await transaction(async db=>{
    await member(db,project,user,"edit");
    const {rowCount}=await db.query("INSERT INTO lighter_figma_comment_attempts(user_id,id,scan_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[user,key,scan]);
    if(rowCount)return {fresh:true,remote:null};
    const {rows:[previous]}=await db.query("SELECT remote_id FROM lighter_figma_comment_attempts WHERE user_id=$1 AND id=$2 AND scan_id=$3",[user,key,scan]);
    return {fresh:false,remote:previous?.remote_id};
  });
  if(!claim.fresh){
    if(claim.remote)return json({sent:true});
    throw new Problem("이 전송의 결과를 확인할 수 없어요. Figma에서 댓글을 먼저 확인해 주세요.",409);
  }
  let posted:{id:string};
  try { posted=await figmaRequest<{id:string}>(token,"files/"+source.fileKey+"/comments",{message,...(anchor?{client_meta:anchor}:{})}); }
  catch(error) {
    if(error instanceof Problem&&[400,401,403,404,429].includes(error.status))await database().query("DELETE FROM lighter_figma_comment_attempts WHERE user_id=$1 AND id=$2 AND remote_id IS NULL",[user,key]);
    else throw new Problem("전송 결과를 확인할 수 없어요. 중복 댓글을 피하려면 Figma에서 먼저 확인해 주세요.",409);
    throw error;
  }
  if(typeof posted.id!=="string"||!posted.id)throw new Problem("Figma에서 댓글 등록 결과를 확인해 주세요.",409);
  await database().query("UPDATE lighter_figma_comment_attempts SET remote_id=$3 WHERE user_id=$1 AND id=$2",[user,key,posted.id]);
  return json({sent:true});
}

export async function handleFigma(data:Record<string,unknown>,user:string) {
  const project=id(data.project);
  if(data.action==="figma:connect")return json({url:await startFigma(project,user)});
  if(data.action==="figma:status"||data.action==="figma:disconnect"){
    return transaction(async db=>{
      await member(db,project,user);
      if(data.action==="figma:disconnect"){
        await db.query("DELETE FROM lighter_figma_oauth WHERE user_id=$1",[user]);
        await db.query("DELETE FROM lighter_figma_connections WHERE user_id=$1",[user]);
        previews.clear(user+"|");frames.clear(user+"|");
      }
      const result=await db.query("SELECT 1 FROM lighter_figma_connections WHERE user_id=$1",[user]);
      return json({configured:Boolean(figmaConfig()),connected:Boolean(result.rowCount)});
    });
  }
  await transaction(async db=>{await member(db,project,user,"edit");});
  const token=await figmaAccess(user);
  if(data.action==="figma:comment-target"||data.action==="figma:comment")return comment(data,user,project,token);
  const link=parseFigmaLink(data.link);
  const prefix=[user,project,link.fileKey].join("|")+"|";
  const loadFrame=(node:string,version?:string)=>frames.get(
    prefix+JSON.stringify([node,version]),()=>getFrame(token,link.fileKey,node,version),
    frame=>!version&&frame.version?prefix+JSON.stringify([node,frame.version]):undefined,
  );
  if(data.action==="figma:list")return json(await listFrames(token,link,node=>loadFrame(node)));
  if(data.action!=="figma:preview"&&data.action!=="figma:inspect")throw new Problem("지원하지 않는 Figma 요청이에요.");
  const node=typeof data.node==="string"?normalizeNode(data.node):undefined;
  if(!node)throw new Problem("검사할 Figma 프레임을 선택해 주세요.");
  const version=typeof data.version==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(data.version)?data.version:undefined;
  const preview=await previews.get(prefix+JSON.stringify([node,version]),async()=>{
    const current=await loadFrame(node,version);
    const source=figmaSource(link,current);
    if(version&&source.version!==version)throw new Problem("프레임 버전을 확인할 수 없어요. 목록을 다시 불러와 주세요.",409);
    const render=await renderFrame(token,source.fileKey,node,source.version);
    return {file:new File([render],(source.frameName.replace(/[<>:"/\\|?*\u0000-\u001f]/g,"_").slice(0,100)||"figma-frame")+".png",{type:"image/png"}),
      source,context:frameContext(current.frame),hash:createHash("sha256").update(Buffer.from(await render.arrayBuffer())).digest("hex")};
  });
    if(data.action==="figma:preview")return new Response(preview.file,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  if (!data.retryScan && data.previewHash !== preview.hash) throw new Problem("프레임이 바뀌었어요. 미리보기를 새로고침한 뒤 검사해 주세요.",409);
  return handleImageRequest({action:data.retryScan?"image:retry":"image:start",project,file:preview.file,scan:data.retryScan},user,preview);
}



