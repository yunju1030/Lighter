"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { recentRequests } from "./recent";
import { AccountError, accountBlob, accountCall, useAccount } from "../account";
import { cacheImage } from "../images/memory";
import { projectStudioHref } from "../editor/routes";
import { AnalysisScreen } from "../analysis-screen";
import { imageHref, type ImageFinding, type ImageScan } from "../images/types";
import type { FigmaFrame, FigmaSource } from "./types";

type Connection={configured:boolean;connected:boolean};
type Catalog={name:string;version?:string;frames:FigmaFrame[];preferred?:string};

export function FigmaImport({ project }: { project:string }) {
  const router=useRouter();
  const {status}=useAccount();
  const [connection,setConnection]=useState<Connection>();
  const [refresh,setRefresh]=useState(0);
  const [link,setLink]=useState("");
  const [lookup,setLookup]=useState("");
  const [catalog,setCatalog]=useState<Catalog>();
  const [node,setNode]=useState("");
  const [preview,setPreview]=useState<{blob:Blob;url:string;hash:string}>();
  const [previewRefresh,setPreviewRefresh]=useState(0);
  const [loadingPreview,setLoadingPreview]=useState(false);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [requests]=useState(()=>recentRequests<Blob>(8,180_000));
  const [retryAt,setRetryAt]=useState<number>();
  const version=catalog?.version;
  useEffect(()=>{
    if(retryAt===undefined)return;
    let timer:number;
    function release(){
      const remaining=retryAt!-Date.now();
      if(remaining<=0)setRetryAt(undefined);
      else timer=window.setTimeout(release,Math.min(remaining,2_147_000_000));
    }
    release();
    return()=>window.clearTimeout(timer);
  },[retryAt]);
  function showError(cause:unknown){
    if(cause instanceof AccountError&&cause.status===429&&cause.retryAt!==undefined){
      const time=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"}).format(Math.ceil(cause.retryAt/60_000)*60_000);
      setRetryAt(cause.retryAt);
      setError(cause.message+" "+time+"부터 다시 시도 가능해요.");
    }else setError((cause as Error).message);
  }
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    let active=true;
    accountCall<Connection>("figma:status",{project}).then(value=>{if(active)setConnection(value);},cause=>{if(active)setError(cause.message);});
    return()=>{active=false;};
  },[project,refresh]);
  useEffect(()=>{
    if(!node||!lookup)return;
    let active=true,objectUrl="";
    setPreview(undefined);setLoadingPreview(true);setError("");
    const key=JSON.stringify([project,lookup,node,version]);
    requests.get(key,()=>accountBlob("figma:preview",{project,node,link:lookup,version})).then(async blob=>{
      const digest=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
      if(!active)return;
      objectUrl=URL.createObjectURL(blob);
      setPreview({blob,url:objectUrl,hash:Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("")});
    }).catch(cause=>{if(active)showError(cause);}).finally(()=>{if(active)setLoadingPreview(false);});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[lookup,node,project,previewRefresh,requests,version]);

  async function connectionAction(action:"connect"|"disconnect") {
    setBusy(action);setError("");
    try{
      if(action==="connect"){
        const {url}=await accountCall<{url:string}>("figma:connect",{project});
        location.assign(url);return;
      }
      setConnection(await accountCall<Connection>("figma:disconnect",{project}));
      requests.clear("");setCatalog(undefined);setLookup("");setNode("");setPreview(undefined);
    }catch(cause){showError(cause);}
    finally{if(mounted.current)setBusy("");}
  }
  async function load(event:FormEvent) {
    event.preventDefault();
    if(busy)return;
    setBusy("list");setError("");setCatalog(undefined);setNode("");setPreview(undefined);
    try{
      const value=await accountCall<Catalog>("figma:list",{project,link});
      setLookup(link);setCatalog(value);setNode(value.preferred??value.frames[0]?.id??"");
    }catch(cause){showError(cause);}
    finally{setBusy("");}
  }
  async function inspect() {
    if(!preview||busy)return;
    setBusy("inspect");setError("");
    try{
      const scan=await accountCall<ImageScan>("figma:inspect",{project,link:lookup,node,version,previewHash:preview.hash});
      cacheImage(project,scan.id,new File([preview.blob],scan.name,{type:"image/png"}));
      if(mounted.current)router.push(scan.status==="complete"?projectStudioHref(project,scan.id,"figma"):imageHref(project,scan.id));
    }catch(cause){showError(cause);setBusy("");}
  }
  return <div className="upload-form figma-import">
    {busy === "inspect" && preview && <AnalysisScreen name={catalog?.frames.find((frame)=>frame.id===node)?.name ?? "Figma"} preview={<img src={preview.url} alt="분석하는 Figma 프레임" />} />}
    {!connection&&!error&&<p role="status">Figma 연결 확인 중…</p>}
    {!connection&&error&&<button className="button secondary" onClick={()=>{setError("");setRefresh(value=>value+1);}}>연결 상태 다시 확인</button>}
    {connection&&!connection.configured&&<p role="status">Figma OAuth 앱 설정이 필요해요.</p>}
    {connection&&!connection.connected&&<button className="button primary" disabled={!connection.configured||Boolean(busy)} onClick={()=>void connectionAction("connect")}>Figma 계정 연결</button>}
    {connection?.connected&&<>
      <div className="figma-connection"><span className="badge">Figma 연결됨</span><button className="button secondary" disabled={Boolean(busy)} onClick={()=>void connectionAction("disconnect")}>연결 해제</button></div>
      <form className="upload-form" onSubmit={load}><label>Figma 디자인 링크
        <input type="url" value={link} onChange={event=>{setLink(event.target.value);setCatalog(undefined);setNode("");setPreview(undefined);}} placeholder="https://www.figma.com/design/…" required disabled={Boolean(busy)} />
      </label><button className="button secondary" disabled={!connection.configured||Boolean(busy)||retryAt!==undefined}>{busy==="list"?"프레임 불러오는 중…":"프레임 불러오기"}</button></form>
      {catalog&&<>
        <h3>{catalog.name}</h3>
        {catalog.frames.length?<label>프레임 <select value={node} disabled={Boolean(busy)||retryAt!==undefined} onChange={event=>{setPreview(undefined);setNode(event.target.value);}}>
          {catalog.frames.map(frame=><option value={frame.id} key={frame.id}>{frame.path?frame.path+" · ":""}{frame.name}</option>)}
        </select></label>:<p>보이는 프레임을 찾지 못했어요. Figma에서 특정 프레임 링크를 복사해 보세요.</p>}
        {loadingPreview&&<p role="status">프레임 미리보기 불러오는 중…</p>}
        {preview&&<img className="manual-image" alt="선택한 Figma 프레임 미리보기" src={preview.url}/>}
        {node&&!loadingPreview&&error&&<button className="button secondary" disabled={Boolean(busy)||retryAt!==undefined} onClick={()=>setPreviewRefresh(value=>value+1)}>프레임 미리보기 새로고침</button>}
        {preview&&<><small>검사를 시작하면 렌더링 이미지와 보이는 레이어 정보가 OpenRouter로 전송돼요.</small><button className="button primary" disabled={Boolean(busy)||!status?.imageAnalysis} onClick={()=>void inspect()}>{busy==="inspect"?"프레임 검사 중…":"선택한 프레임 검사"}</button>
          {status&&!status.imageAnalysis&&<p role="status">서버에 OPENROUTER_API_KEY를 설정해 주세요.</p>}</>}
      </>}
    </>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}

export function FigmaFeedback({ project,scan,source,finding,item }: {project:string;scan:string;source:FigmaSource;finding?:ImageFinding;item:number}) {
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState("");
  const [review,setReview]=useState<{message:string;anchored:boolean;proof:string}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [sent,setSent]=useState(false);
  async function preview(event:FormEvent) {
    event.preventDefault();
    const message=draft.trim();
    if(!message||busy)return;
    setBusy(true);setError("");
    try{
      const result=await accountCall<{anchored:boolean;proof:string}>("figma:comment-target",{project,scan,item:finding?item:undefined,message});
      setReview({message,...result});
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }
  async function send() {
    if(!review||busy)return;
    setBusy(true);setError("");
    try{
      await accountCall("figma:comment",{project,scan,item:finding?item:undefined,message:review.message,proof:review.proof,pin:review.anchored,confirm:true});
      setSent(true);setOpen(false);
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="change figma-feedback">
    <a className="library-link" href={source.url} target="_blank" rel="noopener noreferrer">Figma 원본 열기</a>
    {!open&&<button className="button secondary" onClick={()=>{
      setOpen(true);setSent(false);setReview(undefined);setError("");
      setDraft([source.frameName,source.url,finding?.verification,finding?.severity==="red"?finding.improvement:undefined].filter(Boolean).join("\n").slice(0,2000));
    }}>Figma에 검토 의견 남기기</button>}
    {sent&&<p role="status">Figma에 댓글을 등록했어요.</p>}
    {open&&!review&&<form className="upload-form" onSubmit={preview}><label>Figma 댓글<textarea value={draft} maxLength={2000} required rows={5} disabled={busy} onChange={event=>setDraft(event.target.value)}/></label>
      <button className="button secondary" disabled={busy}>{busy?"댓글 위치 확인 중…":"전송 내용 미리보기"}</button></form>}
    {open&&review&&<><p className="figma-comment-preview">{review.message}</p>
      <small>{review.anchored?"확인한 텍스트 위치에 댓글을 고정해요.":"파일에 댓글을 남기고 위치는 지정하지 않아요."}</small>
      <div className="upload-actions"><button className="button secondary" disabled={busy} onClick={()=>setReview(undefined)}>내용 수정</button>
      <button className="button primary" disabled={busy} onClick={()=>void send()}>{busy?"전송 중…":"Figma로 전송"}</button></div></>}
    {open&&<button className="text-button" disabled={busy} onClick={()=>setOpen(false)}>닫기</button>}
    {error&&<><p className="error" role="alert">{error}</p><Link className="library-link" href={"/projects/"+project+"?scan=figma"}>Figma 연결 확인</Link></>}
  </section>;
}



