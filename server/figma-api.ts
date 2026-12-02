import { figmaRetryAt } from "./figma-rate.ts";
import type { FigmaFrame, FigmaSource } from "../app/figma/types";
import { maxImageSize } from "../app/images/types.ts";
import { Problem } from "./project-access.ts";

const fileKeyPattern = /^[A-Za-z0-9]{8,128}$/;
export function normalizeNode(value: string) {
  const match = /^(\d{1,16})[:-](\d{1,16})$/.exec(value);
  return match ? match[1]+":"+match[2] : undefined;
}
export function parseFigmaLink(value: unknown) {
  const invalid = () => new Problem("Figma에서 디자인 파일 또는 프레임의 링크를 복사해 붙여 넣어 주세요.");
  if (typeof value !== "string" || value.length > 2048) throw invalid();
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw invalid(); }
  const parts = url.pathname.split("/").filter(Boolean);
  const fileKey = parts[2] === "branch" ? parts[3] : parts[1];
  if (url.protocol !== "https:" || !["www.figma.com","figma.com"].includes(url.hostname) || url.port || url.username || url.password ||
      !["design","file"].includes(parts[0]) || !fileKeyPattern.test(parts[1]??"") || !fileKeyPattern.test(fileKey??"")) throw invalid();
  const requested = url.searchParams.get("node-id");
  const preferred = requested === null ? undefined : normalizeNode(requested);
  if (requested !== null && !preferred) throw invalid();
  const canonical = new URL("/design/"+(parts[2]==="branch" ? parts[1]+"/branch/"+fileKey : fileKey)+"/", "https://www.figma.com");
  if (preferred) canonical.searchParams.set("node-id",preferred.replace(":","-"));
  return { fileKey, preferred, url:canonical.toString() };
}
export type FigmaNode = {
  type:string; id:string; name:string; visible?:boolean; characters?:string; children?:FigmaNode[];
  size?:{ x:number; y:number };
  relativeTransform?:number[][];
  interactions?: { trigger?:{ type?:string }; actions?:{ type?:string; destinationId?:string; navigation?:string }[] }[];
  transitionNodeID?: string | null;
};

async function bytes(response: Response, limit: number) {
  if (Number(response.headers.get("content-length"))>limit || !response.body) throw new Problem("Figma 응답이 너무 크거나 비어 있어요.",413);
  const reader=response.body.getReader();
  let size=0;
  const chunks: Buffer[]=[];
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>limit) { await reader.cancel().catch(()=>undefined); throw new Problem("Figma 응답이 너무 커요. 특정 프레임 링크를 사용해 주세요.",413); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}

export async function figmaRequest<T>(token: string, path: string, body?: Record<string,unknown>): Promise<T> {
  const response = await fetch("https://api.figma.com/v1/"+path,{
    method:body ? "POST":"GET", redirect:"error",cache:"no-store",signal:AbortSignal.timeout(18_000),
    headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},
    body:body ? JSON.stringify(body):undefined,
  });
  if (response.status===401) throw new Problem("Figma에서 연결이 만료됐어요. 자신의 Figma 계정을 다시 연결해 주세요.",401);
  if (response.status===403 || response.status===404) throw new Problem(body
    ? "Figma가 댓글 등록을 허용하지 않았어요. 연결한 계정의 파일 접근·댓글 권한과 앱 권한을 확인해 주세요."
    : response.status===403
      ? "연결한 Figma 계정에 접근 권한이 없어요. 파일 소유자에게 공유를 요청하거나 접근 가능한 계정을 다시 연결해 주세요."
      : "Figma에서 파일이나 프레임을 찾을 수 없어요. 원본을 열어 링크를 다시 복사하고 연결한 계정에 공유됐는지 확인해 주세요.",response.status);
  if (response.status===429) {
    const error=new Problem("Figma 요청 한도에 도달했어요.",429);
    const header=response.headers.get("Retry-After");
    error.retryAt=figmaRetryAt(header);
    const endpoint=path.startsWith("images/")?"/v1/images/:file":path.includes("/nodes?")?"/v1/files/:file/nodes":path.endsWith("/comments")?"/v1/files/:file/comments":"/v1/files/:file";
    console.warn("[figma] 429",{method:body?"POST":"GET",endpoint,retryAfter:header===null?"missing":error.retryAt===undefined?"invalid":header});
    throw error;
  }
  if (body&&response.status===400) throw new Problem("Figma가 댓글 내용을 받지 못했어요. 원본에서 댓글 권한과 위치를 확인해 주세요.",400);
  if (!response.ok) throw new Problem("Figma 요청을 완료하지 못했어요.",502);
  return JSON.parse((await bytes(response,12*1024*1024)).toString("utf8")) as T;
}

export function collectFrames(root: FigmaNode) {
  const frames:FigmaFrame[]=[];
  function walk(node:FigmaNode,path:string[],parent?:string) {
    if (node.visible===false || frames.length>=100) return;
    if (node.type==="FRAME" && normalizeNode(node.id)) frames.push({id:node.id,name:node.name,path:path.join(" / "),topLevel:parent==="CANVAS"});
    for (const child of node.children??[]) walk(child,node.type==="DOCUMENT"?path:[...path,node.name],node.type);
  }
  walk(root,[]);
  return frames;
}
export async function getFrame(token:string, fileKey:string, nodeId:string, version?:string) {
  const data = await figmaRequest<{name:string;version?:string;nodes:Record<string,{document:FigmaNode}|null>}>(
    token,"files/"+fileKey+"/nodes?"+new URLSearchParams({ids:nodeId,geometry:"paths",...(version?{version}:{})}),
  );
  const frame=data.nodes?.[nodeId]?.document;
  if (!frame || frame.type!=="FRAME" || frame.visible===false) throw new Problem("링크가 보이는 디자인 프레임을 가리키는지 확인하고 Figma에서 링크를 다시 복사해 주세요.",404);
  return {frame,version:data.version,fileName:data.name};
}
export async function listFrames(token:string, link:ReturnType<typeof parseFigmaLink>, load= (node:string)=>getFrame(token,link.fileKey,node)) {
  let data: {name:string;version?:string;document:FigmaNode} | undefined;
  try { data=await figmaRequest(token,"files/"+link.fileKey+"?depth=4"); }
  catch (error) {
    if (!link.preferred || !(error instanceof Problem) || error.status!==413) throw error;
  }
  const frames=data ? collectFrames(data.document) : [];
  if (!link.preferred) return {name:data?.name??"",frames,version:data?.version,preferred:undefined};
  if (frames.some(frame=>frame.id===link.preferred)) return {name:data?.name??"",frames,version:data?.version,preferred:link.preferred};
  const selected=await load(link.preferred);
  return {name:selected.fileName,frames:[{id:selected.frame.id,name:selected.frame.name,path:selected.fileName,topLevel:false},...frames],version:selected.version,preferred:selected.frame.id};
}

function renderHost(host:string) {
  return ["s3-alpha-sig.figma.com","s3-alpha.figma.com","images.figma.com","figma-alpha-api.s3.us-west-2.amazonaws.com","figma-alpha-api.s3.amazonaws.com"].includes(host);
}
export async function renderFrameSvg(token:string,fileKey:string,nodeId:string,version:string,outline:boolean) {
  const query=new URLSearchParams({ids:nodeId,format:"svg",version,svg_outline_text:String(outline),svg_include_node_id:"true",use_absolute_bounds:"true"});
  const rendered=await figmaRequest<{images:Record<string,string|null>}>(token,"images/"+fileKey+"?"+query);
  const reply=rendered.images?.[nodeId];
  if(!reply)throw new Problem("이 버전의 Figma SVG가 없어요.",422);
  const url=new URL(reply);
  if(url.protocol!=="https:"||url.port||url.username||url.password||!renderHost(url.hostname))throw new Problem("Figma 자산 주소를 확인할 수 없어요.",502);
  const response=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(18_000)});
  if(!response.ok)throw new Problem("이 Figma 버전의 자산을 불러오지 못했어요.",502);
  return (await bytes(response,14*1024*1024)).toString("utf8");
}
export async function renderFrame(token:string,fileKey:string,nodeId:string,version?:string) {
  const query=new URLSearchParams({ids:nodeId,format:"png",scale:"1",use_absolute_bounds:"true"});
  if(version) query.set("version",version);
  const rendered=await figmaRequest<{images:Record<string,string|null>}>(token,"images/"+fileKey+"?"+query);
  const target=rendered.images?.[nodeId];
  if(!target) throw new Problem("이 프레임을 이미지로 렌더링할 수 없어요.",422);
  const url=new URL(target);
  if(url.protocol!=="https:"||url.port||url.username||url.password||!renderHost(url.hostname)) throw new Problem("Figma 렌더링 이미지 주소를 확인할 수 없어요.",502);
  const response=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(18_000)});
  if(!response.ok) throw new Problem("Figma 렌더링 이미지를 가져올 수 없어요.",502);
  const png=await bytes(response,maxImageSize);
  if(png.length<8||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a") throw new Problem("Figma 렌더링 이미지 형식을 확인할 수 없어요.",502);
  return new Blob([new Uint8Array(png)],{type:"image/png"});
}

export function frameContext(root:FigmaNode) {
  const nodes:unknown[]=[];
  const remaining=[root];
  while(remaining.length && nodes.length<90) {
    const item=remaining.pop()!;
    if(item.visible===false)continue;
    const links = (item.interactions ?? []).slice(0,12).flatMap(interaction =>
      (interaction.actions ?? []).slice(0,12).flatMap(action =>
        action.type === "NODE" && action.destinationId && normalizeNode(action.destinationId) ?
          [{ to: action.destinationId, trigger: interaction.trigger?.type, navigation: action.navigation }] : []));
    if (item.transitionNodeID && normalizeNode(item.transitionNodeID)) links.push({to:item.transitionNodeID,trigger:undefined,navigation:undefined});
    const text = item.type === "TEXT" ? item.characters?.trim() : undefined;
    if (text || links.length || ["INSTANCE","COMPONENT","FRAME"].includes(item.type)) {
      nodes.push({ id:item.id, kind:item.type, name:item.name?.slice(0,160), text:text?.slice(0,250), links });
    }
    for(const child of [...(item.children??[])].reverse()) remaining.push(child);
  }
  while (JSON.stringify(nodes).length > 8000) nodes.pop();
  return JSON.stringify(nodes);
}

const normalize=(value:string)=>value.normalize("NFKC").replace(/\s+/g," ").trim();
export function verifiedTextAnchor(root:FigmaNode,evidence:string) {
  const normalizeEvidence=normalize(evidence);
  if(normalizeEvidence.length<4||!root.size||root.size.x<=0||root.size.y<=0) return;
  const hits:({x:number;y:number}|undefined)[]=[];
  function walk(node:FigmaNode, point:{x:number;y:number}|undefined) {
    if(node.visible===false)return;
    if (node.type==="TEXT"&&node.characters&&normalize(node.characters)===normalizeEvidence) {
      const size=node.size;
      hits.push(point&&size&&size.x>0&&size.y>0 ? {x:point.x+size.x/2,y:point.y+size.y/2}:undefined);
    }
    for(const child of node.children??[]) {
      const m=child.relativeTransform;
      const translation=point&&m&&m[0]?.[0]===1&&m[0]?.[1]===0&&m[1]?.[0]===0&&m[1]?.[1]===1&&Number.isFinite(m[0]?.[2])&&Number.isFinite(m[1]?.[2])
        ? {x:point.x+m[0][2],y:point.y+m[1][2]}:undefined;
      walk(child,translation);
    }
  }
  walk(root,{x:0,y:0});
  const point=hits.length===1?hits[0]:undefined;
  if(point&&point.x>=0&&point.y>=0&&point.x<=root.size.x&&point.y<=root.size.y)return {node_id:root.id,node_offset:point};
}

export function figmaSource(link:ReturnType<typeof parseFigmaLink>,doc:Awaited<ReturnType<typeof getFrame>>):FigmaSource {
  const url=new URL(link.url);
  url.pathname += encodeURIComponent(doc.fileName || "frame");
  url.searchParams.set("node-id",doc.frame.id.replace(":","-"));
  return {fileKey:link.fileKey,nodeId:doc.frame.id,url:url.toString(),frameName:doc.frame.name,fileName:doc.fileName,version:doc.version};
}

