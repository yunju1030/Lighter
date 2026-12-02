import { attr, elements, htmlElement, parseMarkup, type Element } from "./inspection.ts";
import { validColor, type ElementEdit } from "../editor/edits.ts";

const decoration = /^(svg|img|i|use|path|script|style|template|noscript|iframe|object|embed)$/;
const escapetext = (value:string)=>value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const escapeattr = (value:string)=>escapetext(value).replaceAll('"',"&quot;");
export function htmlTargets(source:string){
  const document=parseMarkup(source);
  const nodes=elements(document);
  return {document,targets:nodes.flatMap(node=>{
    const loc=node.sourceCodeLocation?.startTag;
    if(!loc||!htmlElement(node)||/^(html|head|body|meta|link|base|title|textarea|option)$/.test(node.tagName)||decoration.test(node.tagName))return [];
    for(let p=node.parentNode;p&&"tagName" in p;p=p.parentNode)if(decoration.test(p.tagName))return [];
    const parts=node.childNodes.filter(c=>"value" in c&&Boolean(c.value.trim()));
    const part=parts.length===1&&"value" in parts[0]?parts[0]:undefined;
    const style=attr(node,"style");
    const checkbox=node.tagName==="input"&&attr(node,"type")?.toLowerCase()==="checkbox";
    const checked=node.sourceCodeLocation?.attrs?.checked;
    const unchecked=!!(checkbox&&checked&&!/\schecked(?=[\s=>/])/i.test(source.slice(checked.endOffset,loc.endOffset)));
    return [{id:String(loc.startOffset),name:node.tagName+(attr(node,"id")?" #"+attr(node,"id"):""),node,loc,part,style,unchecked,color:!!part&&!/\b(?:fill|stroke|background-clip\s*:\s*text)\b/i.test(style??"")}];
  })};
}
export type HtmlTarget=ReturnType<typeof htmlTargets>["targets"][number];
export function editHtml(source:string,changes:Record<string,ElementEdit>,checkOffsets:string[]=[]) {
  const {targets}=htmlTargets(source);
  const patches:{start:number;end:number;value:string}[]=[];
  const byId=new Map(targets.map(t=>[t.id,t]));
  const combined:Record<string,ElementEdit>=Object.fromEntries(checkOffsets.map(id=>[id,{unchecked:true} satisfies ElementEdit]));
  for(const [id,change] of Object.entries(changes))combined[id]={...combined[id],...change};
  for(const [id,edit] of Object.entries(combined)){
    const t=byId.get(id);
    if(!t)throw new Error("원본 HTML 요소를 찾을 수 없어요.");
    const {node,loc,part,style}=t;
    if([edit.x,edit.y,edit.width,edit.height].some(v=>v!==undefined))throw new Error("이 HTML 요소는 위치와 크기 수정을 지원하지 않아요.");
    if(edit.text!==undefined){
      const position=part?.sourceCodeLocation;
      if(!position||!part)throw new Error("이 요소에는 단일 직접 텍스트가 없어요. 안쪽 텍스트 요소를 선택해 주세요.");
      const whitespace=/^(\s*)[\s\S]*?(\s*)$/.exec(part.value)!;
      patches.push({start:position.startOffset,end:position.endOffset,value:whitespace[1]+escapetext(edit.text)+whitespace[2]});
    }
    if(edit.color!==undefined||edit.fontSize!==undefined){
      if(!part||edit.color!==undefined&&(!t.color||!validColor(edit.color))||edit.fontSize!==undefined&&(!Number.isFinite(edit.fontSize)||edit.fontSize<6||edit.fontSize>144))throw new Error("이 요소는 단색 텍스트 수정을 지원하지 않아요.");
      const range=node.sourceCodeLocation?.attrs?.style;
      let pos=loc.endOffset-1;
      if(source[pos-1]==="/")pos--;
      const value=' style="'+escapeattr([style,edit.color?"color:"+edit.color+"!important":null,edit.fontSize!==undefined?"font-size:"+edit.fontSize+"px!important":null].filter(Boolean).join(";"))+'"';
      patches.push({start:range?.startOffset??pos,end:range?.endOffset??pos,value});
    }
    if(edit.unchecked){
      const range=node.sourceCodeLocation?.attrs?.checked;
      if(!range||!t.unchecked)throw new Error("이 요소에는 해제할 수 있는 정적 기본 선택이 없어요.");
      patches.push({start:range.startOffset,end:range.endOffset,value:""});
    }
  }
  patches.sort((a,b)=>a.start-b.start);
  let cursor=0, html="";
  for(const patch of patches){
    if(patch.start<cursor)throw new Error("수정 범위가 겹쳐요.");
    html+=source.slice(cursor,patch.start)+patch.value;cursor=patch.end;
  }
  html+=source.slice(cursor);
  let index=0,delta=0;
  const offsets=new Map<number,string>();
  for(const target of [...targets].sort((a,b)=>a.loc.startOffset-b.loc.startOffset)){
    const pos=target.loc.startOffset;
    while(index<patches.length&&patches[index].end<=pos){
      const p=patches[index++];delta+=p.value.length-(p.end-p.start);
    }
    if(target.part||target.unchecked||!/^(div|main|section|article|header|footer|nav|form|aside)$/.test(target.node.tagName))offsets.set(pos+delta,target.id);
  }
  return {html,offsets};
}


