"use client";
import { useRef,useState,type FormEvent } from "react";
import { accountCall } from "../account";
import type { ElementEdit } from "./edits";

type Advice={explanation:string;proposal?:{text:string;reason:string};current?:string};
export function StudioAI({project,target,kind,page,node,frame,name,current,item,canEdit,apply,preview}:{
  project:string;target:string;kind:"figma"|"html"|"image";page?:string;node?:string;frame:string;name?:string;current?:string;item?:number;canEdit:boolean;apply:(edit:ElementEdit)=>void;preview:(text?:string)=>void;
}){
  const [mode,setMode]=useState<"explain"|"edit">("explain");
  const [prompt,setPrompt]=useState("");
  const [busy,setBusy]=useState(false);
  const [advice,setAdvice]=useState<Advice>();
  const [error,setError]=useState("");
  const [showPreview,setShowPreview]=useState(false);
  const pending=useRef(false);
  async function send(event:FormEvent){
    event.preventDefault();
    if(pending.current||!prompt.trim()||mode==="edit"&&(!node||!canEdit||current===undefined))return;
    pending.current=true;setBusy(true);setError("");setAdvice(undefined);setShowPreview(false);preview();
    try{setAdvice(await accountCall<Advice>(kind==="image"?"image:advice":"design:ai",{project,target,scan:kind==="image"?target:undefined,kind,page,node,mode,prompt:prompt.trim(),current,item}));}
    catch(e){setError((e as Error).message);}
    finally{pending.current=false;setBusy(false);}
  }
  return <section className="change studio-ai">
    <h3>AI 검토</h3><p><strong>{frame}</strong>{name?" > "+name:" · 전체 화면"}</p>
    <form className="editor-properties" onSubmit={send}>
      <label>요청 유형<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setAdvice(undefined);setShowPreview(false);preview();}}>
        <option value="explain">근거 설명</option><option value="edit" disabled={!node||!canEdit||current===undefined}>선택 요소 문구 제안</option>
      </select></label>
      <label>AI 요청<textarea value={prompt} maxLength={700} rows={3} onChange={e=>setPrompt(e.target.value)} placeholder={mode==="edit"?"이 버튼 문구를 중립적으로 바꿔줘":"이 문구가 왜 문제야?"}/></label>
      <button className="button primary" disabled={busy||!prompt.trim()}>{busy?"AI 응답 대기 중…":"질문 전송"}</button>
    </form>
    {error&&<p role="alert" className="error">{error}</p>}
    {advice&&<div className="editor-properties"><p>{advice.explanation}</p>
      {advice.proposal&&<><dl><dt>대상</dt><dd>{frame} &gt; {name}</dd><dt>현재</dt><dd>{advice.current}</dd><dt>제안</dt><dd>{advice.proposal.text}</dd><dt>이유</dt><dd>{advice.proposal.reason}</dd></dl>
      <div className="editor-actions"><button className="button secondary" aria-pressed={showPreview} disabled={!canEdit||current!==advice.current} onClick={()=>{preview(showPreview?undefined:advice.proposal?.text);setShowPreview(!showPreview);}}>{showPreview?"이전 상태 보기":"제안 미리보기"}</button>
      <button className="button primary" disabled={!canEdit||current!==advice.current} onClick={()=>{if(advice.proposal){preview();apply({text:advice.proposal.text});setAdvice(undefined);setShowPreview(false);}}}>변경안 적용</button>
      <button className="button secondary" onClick={()=>{setAdvice(undefined);setShowPreview(false);preview();}}>거절</button></div></>}
    </div>}
  </section>;
}

