import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseFragment } from "parse5";
import { openSync, type Font } from "fontkit";
import sharp from "sharp";
import { elements, type Element } from "../app/website/inspection.ts";
import { validColor } from "../app/editor/edits.ts";
import type { CanvasLayer, FrameEdits } from "../app/figma/editor-types";
import type { FigmaNode } from "./figma-api.ts";

type Box={x:number;y:number;width:number;height:number};
type DesignNode=FigmaNode&{absoluteBoundingBox?:Box;characterStyleOverrides?:number[];rotation?:number;style?:{fontFamily?:string;fontWeight?:number;fontSize?:number;letterSpacing?:number;textAlignHorizontal?:string};fills?:{type:string;visible?:boolean;color?:{r:number;g:number;b:number;a:number}}[]};
const value=(element:Element,name:string)=>element.attrs.find(a=>a.name.toLowerCase()===name.toLowerCase())?.value;
const rgb=(v:number)=>Math.round(v*255).toString(16).padStart(2,"0");
const fontCache=new Map<string,Font>();
function fontFor(family:string|undefined,weight:number|undefined){
  const style=weight===400?"Regular":weight===500?"Medium":weight===700?"Bold":undefined;
  if(family!=="Noto Sans KR"||!style)return;
  const path=join(process.env.WINDIR??"C:/Windows","Fonts","NotoSansKR-"+style+".ttf");
  if(!existsSync(path))return;
  try{
    const cached=fontCache.get(path);
    if(cached)return cached;
    const font=openSync(path);
    if(!("layout" in font))return;
    fontCache.set(path,font);return font;
  }catch{return;}
}

function svgElements(svg:string){
  if(svg.length>14*1024*1024||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(svg))throw new Error("지원하지 않는 SVG 문서예요.");
  const list=elements(parseFragment(svg,{sourceCodeLocationInfo:true}));
  if(list[0]?.tagName!=="svg")throw new Error("Figma SVG를 읽을 수 없어요.");
  for(const item of list){
    if(item.namespaceURI!=="http://www.w3.org/2000/svg"||/^(script|foreignObject|style|animate|animateMotion|animateTransform|set|a)$/i.test(item.tagName))
      throw new Error("안전하게 렌더링할 수 없는 레이어가 있어요.");
    for(const a of item.attrs){
      if(/^on/i.test(a.name)||a.name==="base"||a.name==="href"&&!/^(?:#[\w:.-]+|data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=\r\n]+)$/i.test(a.value))throw new Error("외부 자산 참조가 있는 SVG는 편집할 수 없어요.");
      if((a.value.includes("url(")||a.name==="style")&&(/\\|@import|@font-face/i.test(a.value)||[...a.value.matchAll(/url\(\s*([^)]*)\)/gi)].some(m=>!/^['"]?#[\w:.-]+['"]?$/.test(m[1].trim()))))
        throw new Error("확인할 수 없는 SVG 참조가 있어요.");
    }
  }
  return list;
}
function byLayer(elements:Element[]){
  const result=new Map<string,Element[]>();
  for(const element of elements){
    const id=value(element,"data-node-id");
    if(id)result.set(id,[...(result.get(id)??[]),element]);
  }
  return result;
}
function masked(node:Element){
  for(let item:Element|null=node;item;item=item.parentNode&&"tagName" in item.parentNode?item.parentNode:null){
    if(value(item,"mask")||["mask","clipPath","defs","pattern"].includes(item.tagName))return true;
  }
  return false;
}
type Target={loc:{startOffset:number;endOffset:number};fill?:{startOffset:number;endOffset:number};layer:CanvasLayer;font:Font;x:number;y:number;size:number;width:number};
type Shape={element:Element;geometry:{x:number;y:number;width:number;height:number};layer:CanvasLayer};
export function prepareFigmaCanvas(root:DesignNode,outline:string,live:string){
  const outlined=byLayer(svgElements(outline)),textual=byLayer(svgElements(live));
  const frame=root.absoluteBoundingBox;
  if(!frame||!(frame.width>0&&frame.height>0&&frame.width*frame.height<30_000_000))throw new Error("지원하지 않는 프레임 크기예요.");
  const layers:CanvasLayer[]=[];
  const targets=new Map<string,Target>();
  const shapes=new Map<string,Shape>();
  function walk(node:DesignNode,autoLayout=false){
    if(node.visible===false)return;
    const layout=(node as DesignNode&{layoutMode?:string}).layoutMode;
    const locked=autoLayout||Boolean(layout&&layout!=="NONE");
    if(node.type==="TEXT"){
      const b=node.absoluteBoundingBox;
      const box=b?{x:(b.x-frame!.x)/frame!.width,y:(b.y-frame!.y)/frame!.height,w:b.width/frame!.width,h:b.height/frame!.height}:undefined;
      const a=outlined.get(node.id),l=textual.get(node.id),original=a?.[0],text=l?.[0],loc=original?.sourceCodeLocation;
      const spans=text?.childNodes.filter((item):item is Element=>"tagName" in item)??[];
      const span=spans.length===1&&spans[0].tagName==="tspan"?spans[0]:undefined;
      const rendered=span?.childNodes.map(item=>"value" in item?item.value:"").join("");
      const x=Number(value(span??text??({attrs:[]} as unknown as Element),"x")??NaN);
      const y=Number(value(span??text??({attrs:[]} as unknown as Element),"y")??NaN);
      const size=node.style?.fontSize??0;
      const fill=node.fills?.filter(item=>item.visible!==false);
      const paint=fill?.length===1&&fill[0].type==="SOLID"?fill[0].color:undefined;
      const color=paint&&[paint.r,paint.g,paint.b].every(v=>v>=0&&v<=1)&&(paint.a??1)===1?"#"+rgb(paint.r)+rgb(paint.g)+rgb(paint.b):undefined;
      const font=fontFor(node.style?.fontFamily,node.style?.fontWeight);
      const editable=Boolean(node.characters&&b&&b.width>0&&a?.length===1&&l?.length===1&&original?.tagName==="path"&&text?.tagName==="text"&&loc&&span&&rendered===node.characters
        &&Number.isFinite(x)&&Number.isFinite(y)&&size>0&&color&&font&&!node.characterStyleOverrides?.some(Boolean)&&!node.rotation
        &&!node.style?.letterSpacing&&(!node.style?.textAlignHorizontal||node.style.textAlignHorizontal==="LEFT")
        &&!value(original,"transform")&&!value(text,"transform")&&!masked(original)&&!masked(text)
        &&Math.abs(x-(b.x-frame!.x))<3&&Math.abs(y-(b.y-frame!.y))<b.height+3);
      const layer={id:node.id,name:node.name,text:node.characters,color,box,editable,fontSize:editable?size:undefined,reason:editable?undefined:!font?"서버에서 일치하는 글꼴을 찾을 수 없어요.":"혼합 스타일, 마스크, 복수 문단 또는 변형이 있는 레이어는 원본을 유지해요."};
      layers.push(layer);
      if(editable)targets.set(node.id,{loc:loc!,fill:loc?.attrs?.fill,layer,font:font!,x,y,size,width:b!.width});
    }else if(["RECTANGLE","ELLIPSE","VECTOR","LINE","INSTANCE"].includes(node.type)&&node.absoluteBoundingBox){
      const b=node.absoluteBoundingBox;
      const element=outlined.get(node.id)?.[0];
      const fills=node.fills?.filter(f=>f.visible!==false);
      const paint=fills?.length===1&&fills[0].type==="SOLID"?fills[0].color:undefined;
      const color=paint&&(paint.a??1)===1&&[paint.r,paint.g,paint.b].every(v=>v>=0&&v<=1)?"#"+rgb(paint.r)+rgb(paint.g)+rgb(paint.b):undefined;
      const shape=element?.tagName==="rect"&&outlined.get(node.id)?.length===1&&color&&!masked(element)&&!value(element,"transform")&&!value(element,"style")&&!value(element,"filter");
      const geometry={x:b.x-frame!.x,y:b.y-frame!.y,width:b.width,height:b.height};
      const layer:CanvasLayer={id:node.id,name:node.name,editable:Boolean(shape),color:shape?color:undefined,box:{x:geometry.x/frame!.width,y:geometry.y/frame!.height,w:b.width/frame!.width,h:b.height/frame!.height},
        reason:shape?undefined:"이 레이어의 사진과 도형은 원본 그대로 유지해요."};
      if(shape&&element){
        const aligned=(["x","y","width","height"] as const).every(key=>Math.abs(Number(value(element,key)??0)-geometry[key])<0.25);
        if(aligned&&!locked&&geometry.x>=0&&geometry.y>=0)layer.geometry=geometry;
        shapes.set(node.id,{element,geometry,layer});
      }
      layers.push(layer);
    }
    for(const child of node.children??[])walk(child as DesignNode,locked);
  }
  walk(root);
  for(const {layer} of shapes.values()){
    const b=layer.box;
    if(b&&layer.geometry&&layers.some(other=>other.text!==undefined&&other.box&&other.box.x<b.x+b.w&&other.box.x+other.box.w>b.x&&other.box.y<b.y+b.h&&other.box.y+other.box.h>b.y)){
      layer.geometry=undefined;
      layer.reason="텍스트와 겹치는 배경은 관계를 유지하기 위해 배경색만 바꿀 수 있어요.";
    }
  }
  return {outline,frame,layers,targets,shapes};
}
export async function renderFigmaCanvas(canvas:ReturnType<typeof prepareFigmaCanvas>,edits:FrameEdits){
  let result=canvas.outline;
  const boxes:Record<string,CanvasLayer["box"]>={};
  const patches=Object.entries(edits).flatMap(([id,edit])=>{
    const shape=canvas.shapes.get(id);
    const geometryEdit=[edit.x,edit.y,edit.width,edit.height].some(v=>v!==undefined);
    if(shape){
      if(edit.text!==undefined||edit.fontSize!==undefined||edit.unchecked||edit.color&&!validColor(edit.color)||geometryEdit&&!shape.layer.geometry)throw new Error("이 도형은 요청한 속성을 지원하지 않아요.");
      const {x,y,width,height}={...shape.geometry,...Object.fromEntries(Object.entries(edit).filter(([key])=>["x","y","width","height"].includes(key)))};
      if(geometryEdit){
        if(![x,y,width,height].every(Number.isFinite)||x<0||y<0||width<=0||height<=0||x+width>canvas.frame.width||y+height>canvas.frame.height)throw new Error("도형을 프레임 안에 배치해 주세요.");
        if(canvas.layers.some(layer=>layer.text!==undefined&&layer.box&&x/canvas.frame.width<layer.box.x+layer.box.w&&(x+width)/canvas.frame.width>layer.box.x&&y/canvas.frame.height<layer.box.y+layer.box.h&&(y+height)/canvas.frame.height>layer.box.y))throw new Error("텍스트와 겹치지 않는 위치를 선택해 주세요.");
        boxes[id]={x:x/canvas.frame.width,y:y/canvas.frame.height,w:width/canvas.frame.width,h:height/canvas.frame.height};
      }
      const loc=shape.element.sourceCodeLocation!;
      const attrs={...(edit.color?{fill:edit.color}:{}),...(geometryEdit?{x,y,width,height}:{})};
      return Object.entries(attrs).map(([key,v])=>{
        const range=loc.attrs?.[key],at=loc.startOffset+5;
        return {startOffset:range?.startOffset??at,endOffset:range?.endOffset??at,markup:(range?"":" ")+key+'="'+v+'"'};
      });
    }
    const target=canvas.targets.get(id);
    if(!target||geometryEdit||edit.unchecked||edit.color!==undefined&&!validColor(edit.color))throw new Error("이 Figma 레이어에는 수정할 수 없는 속성이 있어요.");
    const text=edit.text??target.layer.text??"";
    if(text===target.layer.text&&edit.fontSize===undefined){
      if(!edit.color)return {...target.loc,markup:canvas.outline.slice(target.loc.startOffset,target.loc.endOffset)};
      const range=target.fill;
      if(range)return {...range,markup:'fill="'+edit.color+'"'};
      const at=target.loc.startOffset+5;
      return {startOffset:at,endOffset:at,markup:' fill="'+edit.color+'"'};
    }
    if(/[\r\n]/.test(text))throw new Error("한 줄 문구만 지원해요.");
    const run=target.font.layout(text);
    if(run.glyphs.some(glyph=>glyph.id===0))throw new Error("원본 글꼴에서 새 문구의 글자를 찾을 수 없어요.");
    const size=edit.fontSize??target.size;
    if(!Number.isFinite(size)||size<6||size>144||size>target.size*1.35)throw new Error("원본 텍스트 영역을 유지할 수 있는 더 작은 크기를 선택해 주세요.");
    const scale=size/target.font.unitsPerEm;
    let advance=0;
    const paths=run.glyphs.map((glyph,index)=>{
      const p=run.positions[index];
      const x=target.x+(advance+p.xOffset)*scale,y=target.y-p.yOffset*scale;
      advance+=p.xAdvance;
      return '<path transform="translate('+x+' '+y+') scale('+scale+' '+(-scale)+')" d="'+glyph.path.toSVG()+'"/>';
    });
    if(advance*scale>target.width*1.16+2)throw new Error("문구가 원본 텍스트 영역보다 길어요. 더 짧은 문구를 입력해 주세요.");
    if(target.layer.box){
      const h=target.layer.box.h*size/target.size;
      boxes[id]={...target.layer.box,y:target.layer.box.y+target.layer.box.h-h,h,w:Math.max(4,advance*scale)/canvas.frame.width};
    }
    return {...target.loc,markup:'<g fill="'+(edit.color??target.layer.color)+'">'+paths.join("")+'</g>'};
  }).sort((a,b)=>b.startOffset-a.startOffset);
  for(const p of patches)result=result.slice(0,p.startOffset)+p.markup+result.slice(p.endOffset);
  const png=await sharp(Buffer.from(result),{limitInputPixels:30_000_000}).png().toBuffer();
  return {png,boxes};
}
