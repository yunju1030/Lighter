"use client";
import Link from "next/link";
import { strToU8, zipSync } from "fflate";
import { useEffect,useState,type ReactNode } from "react";
import { accountCall } from "../account";
import { useDesignState } from "../editor/state";
import { projectStudioHref } from "../editor/routes";
import { mergeEdit } from "../editor/edits";
import { StudioAI } from "../editor/ai";
import { ElementPanel } from "../editor/components";
import { InspectionMarker, useInspectionMarkers } from "../editor/inspection-markers";
import { StudioTabs, StudioToolbar, useExportDialog, useStudioPanels } from "../editor/stitch-studio";
import { ruleFor } from "../inspection-rules";
import { imageHref,type ImageScan } from "../images/types";
import type { CanvasDocument,CanvasLayer } from "./editor-types";

type Preview={url:string;hash:string;boxes:Record<string,CanvasLayer["box"]>};
export const figmaStudioHref=(project:string,scan:string,item?:number)=>projectStudioHref(project,scan,"figma",item);

export function FigmaStudio({project,scan,navigation,initialIssue}:{project:string;scan:string;navigation?:ReactNode;initialIssue?:number}){
  const design=useDesignState(project,scan,"figma",true);
  const panels = useStudioPanels();
  const [tab,setTab] = useState<"review"|"ai">("review");
  const [catalog,setCatalog]=useState<CanvasDocument&{canEdit:boolean}>();
  const [source,setSource]=useState<ImageScan>();
  const [error,setError]=useState("");
  const [attempt,setAttempt]=useState(0);
  const [selected,setSelected]=useState<string>();
  const selectionKey="lighter.last-layer:"+project+":"+scan;
  useEffect(()=>{setIssue(initialIssue);if(initialIssue!==undefined)setSelected(undefined);else try{setSelected(localStorage.getItem(selectionKey)??undefined);}catch{}},[initialIssue,selectionKey]);
  useEffect(()=>{if(selected)try{localStorage.setItem(selectionKey,selected);}catch{}},[selected,selectionKey]);
  const [issue,setIssue]=useState<number|undefined>(initialIssue);
  const [preview,setPreview]=useState<Preview>();
  const [renderError,setRenderError]=useState("");
  const [original,setOriginal]=useState(false);
  const [exportError,setExportError]=useState("");
  const [zoom,setZoom]=useState(100);
  const markers=useInspectionMarkers();
  const [aiPreview,setAiPreview]=useState<{id:string;text:string}>();
  useEffect(()=>{setAiPreview(undefined);},[selected,issue,original,design.edits]);
  const transient=aiPreview&&aiPreview.id===selected?aiPreview:undefined;
  const edits=original?{}:transient?mergeEdit(design.edits,"frame",transient.id,{text:transient.text}):design.edits;
  const hash=JSON.stringify(edits);
  useEffect(()=>{
    let active=true;
    Promise.all([accountCall<ImageScan>("image:status",{project,scan}),accountCall<CanvasDocument&{canEdit:boolean}>("design:catalog",{project,target:scan,kind:"figma"})]).then(
      ([record,doc])=>{if(active){setSource(record);setCatalog(doc);setError("");}},
      problem=>{if(active)setError((problem as Error).message);},
    );
    return()=>{active=false;};
  },[project,scan,attempt]);
  useEffect(()=>{
    if(!catalog||!design.ready)return;
    let active=true;
    setRenderError("");
    accountCall<{png:string;boxes:Preview["boxes"]}>("design:render",{project,target:scan,kind:"figma",edits:JSON.parse(hash)}).then(result=>{
      if(!active)return;
      const bytes=Uint8Array.from(atob(result.png),c=>c.charCodeAt(0));
      setPreview({hash,boxes:result.boxes,url:URL.createObjectURL(new Blob([bytes],{type:"image/png"}))});
    },problem=>{if(active)setRenderError((problem as Error).message);});
    return()=>{active=false;};
  },[project,scan,catalog,design.ready,hash]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  const target=catalog?.layers.find(item=>item.id===selected);
  const change=target?design.edits.frame?.[target.id]:undefined;
  const matching=preview?.hash===hash;
  const findings=source?.findings??[];
  const finding=issue===undefined?undefined:findings[issue];
  async function download(){
    if(!preview||!matching||original||design.dirty||transient)return;
    setExportError("");
    try {
      const image = new Uint8Array(await (await fetch(preview.url)).arrayBuffer());
      const changes = { frame: catalog?.name, sourceVersion: source?.figma_source?.version, edits: design.edits };
      const archive = zipSync({ "preview.png": image, "changes.json": strToU8(JSON.stringify(changes, null, 2)) });
      const url = URL.createObjectURL(new Blob([new Uint8Array(archive)], { type: "application/zip" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "lighter-figma.zip";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("ZIP을 만들 수 없어요. 다시 시도해 주세요.");
    }
  }
  const exportDisabled = !matching||original||design.dirty||Boolean(transient);
  const exporter = useExportDialog({title:"수정된 디자인 내보내기",format:"Figma 시안 ZIP",
    children:"수정 시안 preview.png · 변경 내역 changes.json", download:()=>void download(),disabled:exportDisabled});
  return <div className="stitch">
    <StudioToolbar project={project} name={catalog?.name ?? source?.name} status={design.busy?"저장 중…":design.dirty?"저장 전":"저장됨"}
      undo={design.canUndo&&!design.busy?design.undo:undefined} redo={design.canRedo&&!design.busy?design.redo:undefined}
      toggleLeft={panels.toggleLeft} toggleRight={panels.toggleRight} exportWork={exportDisabled?undefined:exporter.open} />
    {exporter.view}
    <main className="image-review figma-workspace-editor stitch-studio-layout" data-left={panels.left} data-right={panels.right}>
      <aside className="findings">{navigation}<Link className="library-link" href={imageHref(project,scan)}>Figma 검사 결과</Link><h2>선택 화면의 레이어</h2><div className="studio-layer-list">{catalog?.layers.map(layer=><button key={layer.id} className="finding" aria-pressed={selected===layer.id} onClick={()=>{setSelected(layer.id);setIssue(undefined);setTab("review");panels.openRight();}}>{layer.name}{!layer.editable&&<small>검토만 가능</small>}</button>)}</div>
        <h2>발견 항목</h2><div className="finding-list">{findings.map((item,index)=><button className="finding" key={index} aria-pressed={issue===index} onClick={()=>{setIssue(index);setSelected(undefined);setTab("review");panels.openRight();}}><strong>{item.severity==="red"?"!":"?"} {ruleFor(item.typeId)?.title ?? item.element}</strong></button>)}</div>
      </aside>
      <section className="image-canvas" aria-label="Figma 편집 캔버스">
        <div className="preview-controls image-controls"><strong>{catalog?.name??"Figma 스튜디오"}</strong><div className="tabs">
          <button aria-pressed={original} onClick={()=>setOriginal(true)}>원본</button>
          <button aria-pressed={!original} onClick={()=>setOriginal(false)}>수정본</button>
          <button onClick={()=>setZoom(100)}>화면 너비에 맞추기</button>
          <button aria-label="축소" onClick={()=>setZoom(z=>Math.max(50,z-25))}>−</button>
          <button aria-label="확대" onClick={()=>setZoom(z=>Math.min(300,z+25))}>+ {zoom}%</button>
        </div>{markers.controls}</div>
        {error&&<div className="panel empty"><p role="alert">{error}</p><button className="button secondary" onClick={()=>{setError("");setAttempt(a=>a+1);}}>다시 불러오기</button></div>}
        {!error&&!preview&&!renderError&&<p role="status">검사 당시 Figma 버전을 불러오는 중…</p>}
        {renderError&&<p role="alert" className="error">{renderError}</p>}
        {preview&&<div className="image-viewport" onClick={()=>{setSelected(undefined);setIssue(undefined);}}>
          <div className="image-sheet" style={{width:zoom+"%"}}>
            <img src={preview.url} alt="Figma 시안 미리보기" />
            {catalog?.layers.map(layer=>{
              const box=preview.boxes[layer.id]??layer.box;
              if(!box||box.w<=0||box.h<=0||box.x<0||box.y<0||box.x>1||box.y>1)return null;
              return <button key={layer.id} className={"figma-layer"+(layer.text===undefined?" figma-shape":"")} title={layer.name} aria-label={layer.name} aria-pressed={selected===layer.id}
                style={{left:box.x*100+"%",top:box.y*100+"%",width:Math.min(box.w,1-box.x)*100+"%",height:Math.min(box.h,1-box.y)*100+"%"}}
                onClick={event=>{event.stopPropagation();setSelected(layer.id);setIssue(undefined);setTab("review");panels.openRight();}} />;
            })}
            {findings.map((item,index)=>markers[item.severity??"yellow"]&&<InspectionMarker key={index} severity={item.severity} summary={item.observation} selected={issue===index} x={item.x} y={item.y} select={()=>{setIssue(index);setSelected(undefined);setTab("review");panels.openRight();}} />)}
          </div>
        </div>}
      </section>
      <aside className="evidence image-evidence" aria-label="선택한 요소, 속성, 관련 개선안" data-tab={tab}>
        <div className="stitch-selected-element"><small>선택한 요소</small><strong>{target?.name??finding?.element??catalog?.name}</strong></div>
        <StudioTabs value={tab} select={setTab} />
        <div className="stitch-panel-review">
        <div className="editor-actions">
          <button className="button secondary" disabled={design.busy||!design.canUndo} onClick={design.undo}>되돌리기</button>
          <button className="button secondary" disabled={design.busy||!design.canRedo} onClick={design.redo}>다시 실행</button>
          {catalog?.canEdit&&design.awaitingApproval&&<button className="button secondary" disabled={!matching||original||design.busy} onClick={design.approve}>미리보기 수정 승인</button>}
          {catalog?.canEdit&&<button className="button primary" disabled={!design.dirty||design.awaitingApproval||!matching||original||design.busy||Boolean(transient)} onClick={()=>void design.save()}>Lighter 수정본 저장</button>}
        </div>
        {transient&&<p role="status">AI 제안 미리보기 · 작업 이력에 반영 전</p>}
        {design.status&&<p role="status">{design.status}</p>}
        {design.dirty&&<p role="status">{design.awaitingApproval?"미리보기 · 승인 전":"승인한 수정 · 저장 전"}</p>}
        {!matching&&preview&&!renderError&&<p role="status">수정 시안을 그리는 중…</p>}
        {target ? target.editable ? <ElementPanel key={JSON.stringify([target.id,change])} name={target.name} text={change?.text??target.text} color={change?.color??target.color} fontSize={change?.fontSize??target.fontSize} geometry={target.geometry?{...target.geometry,...Object.fromEntries(Object.entries(change??{}).filter(([key])=>["x","y","width","height"].includes(key)))}:undefined} allowColor
          disabled={original||!design.ready||design.busy||!catalog?.canEdit} apply={patch=>{setOriginal(false);design.change("frame",target.id,patch);}}/> : <section className="change"><h3>선택한 요소</h3><p>{target.name}</p><p>{target.reason}</p></section> :
          <p className="muted">캔버스에서 텍스트를 클릭해 주세요.</p>}
        <section className="change"><h3>{finding?(ruleFor(finding.typeId)?.title??"검토 항목"):"검사 결과"}</h3>{finding?<><p><strong>관찰한 사실</strong> {finding.observation} · {finding.evidence}</p><p><strong>예상 반응</strong> {finding.reason}</p><p><strong>확인 질문</strong> {finding.verification}</p></>:<p className="muted">{findings.length?"마커를 선택해 검사 근거를 볼 수 있어요.":source?"발견 0건 · 원하는 텍스트를 직접 편집할 수 있어요.":"검사 결과를 불러오는 중이에요."}</p>}</section>
        {source?.figma_source&&<a className="library-link" target="_blank" rel="noopener noreferrer" href={source.figma_source.url}>Figma 원본 열기</a>}
        <p className="muted">Lighter에 수정 기록을 저장합니다. 원본 레이어는 같은 Figma 버전에서 불러옵니다. 동일 글꼴의 단일 행 텍스트와 일부 단순 도형을 지원합니다. 자동 레이아웃과 텍스트 배경의 위치·크기는 유지합니다.</p>
        {exportError && <p role="alert">{exportError}</p>}
        </div>
        <div className="stitch-panel-ai">
          {catalog&&<StudioAI key={JSON.stringify([scan,selected,issue,change?.text])} project={project} target={scan} kind="figma" frame={catalog.name} node={target?.id} name={target?.name} item={issue} current={target?.editable?(change?.text??target.text):undefined} canEdit={catalog.canEdit&&!original&&!design.busy&&design.ready} preview={text=>setAiPreview(text!==undefined&&target?{id:target.id,text}:undefined)} apply={patch=>{if(target)design.change("frame",target.id,patch);}}/>}
        </div>
      </aside>
    </main>
  </div>;
}





