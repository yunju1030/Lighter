"use client";
import Link from "next/link";
import { useEffect,useRef,useState,type PointerEvent,type ReactNode } from "react";
import { accountBlob,accountCall,cloudWork,useAccount } from "../account";
import { listWorks,loadWork } from "../website/storage";
import { WebsiteStudio } from "../website/studio";
import { FigmaStudio } from "../figma/studio";
import { FigmaImport } from "../figma/screens";
import { WebsiteUpload } from "../website/upload";
import { Modal } from "../screens";
import { ImageResult } from "../images/screens";
import { cachedImage } from "../images/memory";
import { readPage } from "../website/archive";
import { createPreview } from "../website/preview";
import { projectStudioHref,type ScreenKind } from "./routes";

type Screen={id:string;name:string;kind:ScreenKind};
type Position={x:number;y:number};

function Board({project,screens,selected,choose,online}:{project:string;screens:Screen[];selected:string;choose:(id:string)=>void;online:boolean}){
  const [positions,setPositions]=useState<Record<string,Position>>({});
  const [zoom,setZoom]=useState(100);
  const [mode,setMode]=useState<"select"|"pan"|"arrange">("select");
  const [previews,setPreviews]=useState<Record<string,{url?:string;html?:string}>>({});
  const [failed,setFailed]=useState<Record<string,boolean>>({});
  const objectUrls=useRef<string[]>([]);
  const pending=useRef(new Set<string>());
  useEffect(()=>()=>{for(const url of objectUrls.current)URL.revokeObjectURL(url);},[]);
  const [ready,setReady]=useState(false);
  const pane=useRef<HTMLDivElement>(null);
  const drag=useRef<{startX:number;startY:number;base:Position;screen?:string}>(null);
  const key="lighter.board:"+project;
  const locate=(id:string,i:number)=>positions[id]??{x:32+(i%5)*248,y:32+Math.floor(i/5)*224};
  useEffect(()=>{try{setPositions(JSON.parse(localStorage.getItem(key)??"{}"));}catch{}setReady(true);},[key]);
  useEffect(()=>{if(ready)try{localStorage.setItem(key,JSON.stringify(positions));}catch{}},[positions,key,ready]);
  function start(event:PointerEvent<HTMLElement>,screen?:string){
    if(event.button!==0)return;
    if(screen&&mode==="arrange"){
      event.stopPropagation();
      drag.current={startX:event.clientX,startY:event.clientY,base:locate(screen,screens.findIndex(s=>s.id===screen)),screen};
    }else if(mode==="pan"&&pane.current){
      event.stopPropagation();
      drag.current={startX:event.clientX,startY:event.clientY,base:{x:pane.current.scrollLeft,y:pane.current.scrollTop}};
    }else return;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent){
    const d=drag.current;
    if(!d)return;
    const dx=event.clientX-d.startX,dy=event.clientY-d.startY;
    const screen=d.screen;
    if(screen)setPositions(old=>({...old,[screen]:{x:Math.max(0,d.base.x+dx/(zoom/100)),y:Math.max(0,d.base.y+dy/(zoom/100))}}));
    else pane.current?.scrollTo(d.base.x-dx,d.base.y-dy);
  }
  async function thumbnail(screen:Screen){
    const id=screen.id;
    if(pending.current.has(id))return;
    pending.current.add(id);
    try{
      let preview:{url?:string;html?:string};
      if(screen.kind==="figma"){
        const result=await accountCall<{png:string}>("design:render",{project,target:id,kind:"figma",thumbnail:true});
        preview={url:"data:image/png;base64,"+result.png};
      }else if(screen.kind==="html"){
        const work=online?await cloudWork(project,id):await loadWork(project,id);
        if(!work)throw new Error("작업 파일 없음");
        preview={html:createPreview(readPage(work,work.entry),work,work.entry,undefined,[]).html};
      }else{
        const blob=cachedImage(project,id)??await accountBlob("image:original",{project,scan:id});
        const url=URL.createObjectURL(blob);objectUrls.current.push(url);preview={url};
      }
      setPreviews(old=>({...old,[id]:preview}));
      setFailed(old=>({...old,[id]:false}));
    }catch{setFailed(old=>({...old,[id]:true}));}finally{pending.current.delete(id);}
  }
  function fit(){
    const frame=pane.current;if(!frame)return;
    const index=screens.findIndex(s=>s.id===selected);if(index<0)return;
    const coord=locate(selected,index);
    const next=Math.min(200,Math.max(50,Math.floor(Math.min(frame.clientWidth/260,frame.clientHeight/205)*100)));
    setZoom(next);
    requestAnimationFrame(()=>frame.scrollTo(Math.max(0,coord.x*next/100-12),Math.max(0,coord.y*next/100-12)));
  }
  return <section className="project-board">
    <div className="editor-actions" aria-label="프로젝트 캔버스 도구">
      <button className="button secondary" aria-pressed={mode==="select"} onClick={()=>setMode("select")}>화면 선택</button>
      <button className="button secondary" aria-pressed={mode==="pan"} onClick={()=>setMode("pan")}>캔버스 이동</button>
      <button className="button secondary" aria-pressed={mode==="arrange"} onClick={()=>setMode("arrange")}>프레임 정리</button>
      <button className="button secondary" onClick={()=>setZoom(z=>Math.max(50,z-25))}>−</button>
      <button className="button secondary" onClick={()=>setZoom(z=>Math.min(200,z+25))}>+ {zoom}%</button>
      <button className="button secondary" onClick={fit}>선택 화면에 맞추기</button>
    </div>
    <div className="board-viewport" data-mode={mode} ref={pane} onPointerDown={event=>start(event)} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
      <div className="board-world" style={{width:Math.max(1300,...screens.map((s,i)=>locate(s.id,i).x+260))*zoom/100,height:Math.max(225,...screens.map((s,i)=>locate(s.id,i).y+215))*zoom/100}}>
        {screens.map((screen,index)=>{
          const pos=locate(screen.id,index);
          return <article key={screen.id} className="board-frame panel" data-active={selected===screen.id} onPointerDown={event=>start(event,screen.id)}
            style={{left:pos.x*zoom/100,top:pos.y*zoom/100,transform:"scale("+zoom/100+")",transformOrigin:"top left"}}>
            <button className="board-frame-open" disabled={mode!=="select"} onClick={()=>choose(screen.id)}><strong>{screen.name}</strong>
              {previews[screen.id]?.url&&<img src={previews[screen.id].url} alt="" />}
              {!previews[screen.id]&&<small>{screen.kind==="image"?"이미지 검토":screen.kind==="html"?"웹사이트 화면":"Figma 프레임"}</small>}
            </button>
            {previews[screen.id]?.html&&<iframe title={screen.name+" 미리보기"} className="board-html-preview" sandbox="" srcDoc={previews[screen.id].html} tabIndex={-1}/>}
            {(!previews[screen.id]||screen.kind==="figma")&&<button className="text-button" disabled={mode!=="select"} onClick={()=>void thumbnail(screen)}>{failed[screen.id]?"미리보기 다시 시도":previews[screen.id]?"저장 미리보기 갱신":"미리보기 불러오기"}</button>}
          </article>;
        })}
      </div>
    </div>
  </section>;
}

export function ProjectStudio({project,target,item,titles}:{project:string;target?:string;item?:number;titles:Record<string,string>}){
  const {status}=useAccount();
  const [screens,setScreens]=useState<Screen[]>();
  const [selected,setSelected]=useState("");
  const [visited,setVisited]=useState<string[]>([]);
  const [error,setError]=useState("");
  const [reload,setReload]=useState(0);
  const [importing,setImporting]=useState<"figma"|"html">();
  const [canEdit,setCanEdit]=useState(false);
  const key="lighter.last-screen:"+project;
  const online=Boolean(status?.account);
  useEffect(()=>{
    if(!status)return;
    let active=true;
    const workspace=online?accountCall<{screens:Screen[];canEdit:boolean}>("design:workspace",{project}):
      listWorks(project).then(works=>({screens:works.map((work):Screen=>({id:work.id,name:work.name,kind:"html"})),canEdit:true}));
    workspace.then(({screens:all,canEdit})=>{
      if(!active)return;
      let last="";try{last=localStorage.getItem(key)??"";}catch{}
      const requested = target && all.find(s => s.id === target);
      const next = target ? (requested ? requested.id : "") : (all.find(s => s.id === last)?.id ?? all[0]?.id ?? "");
      setScreens(all);setCanEdit(canEdit);setSelected(next);setVisited(old=>next?[...new Set([...old,next])]:[]);setError(target && !requested ? "이 프로젝트에서 요청한 작업물을 찾을 수 없어요." : "");
    },problem=>{if(active)setError((problem as Error).message);});
    return()=>{active=false;};
  },[project,status,online,target,key,reload]);
  useEffect(()=>{if(selected)try{localStorage.setItem(key,selected);}catch{}},[key,selected]);
  useEffect(()=>{setImporting(undefined);},[target]);
  const login = status && !online && target && !selected && <button className="button secondary" onClick={() => {
    const next = window.location.pathname + window.location.search;
    window.location.assign("/auth?" + new URLSearchParams({ next }));
  }}>로그인하고 작업 열기</button>;
  function choose(id:string){
    setSelected(id);setVisited(old=>old.includes(id)?old:[...old,id]);
    const screen=screens?.find(s=>s.id===id);
    if(screen)window.history.replaceState(window.history.state,"",projectStudioHref(project,id,screen.kind));
  }
  function nav():ReactNode{return <nav className="studio-screens" aria-label="화면">
    <h2>화면 및 프레임</h2>
    <Link className="text-button" href="/samples/studio-pass" target="_blank" rel="noopener noreferrer">Studio Pass 샘플 열기</Link>
    {screens?.map(s=><button key={s.id} className="finding" aria-pressed={s.id===selected} onClick={()=>choose(s.id)}><strong>{s.name}</strong><small>{{figma:"Figma",html:"HTML",image:"이미지 검토"}[s.kind]}</small></button>)}
    <details className="studio-board-details"><summary>화면 가져오기 및 배치</summary>
      <div className="editor-actions"><button className="button secondary" disabled={!online||!canEdit} onClick={()=>setImporting("figma")}>Figma</button><button className="button secondary" disabled={!canEdit} onClick={()=>setImporting("html")}>웹사이트</button><Link className="button secondary" href={"/projects/"+project+"?scan=image"}>이미지</Link></div>
      {screens && <Board project={project} screens={screens} selected={selected} choose={choose} online={online}/>}
    </details>
  </nav>;}
  return <div className="project-studio">
    {login}
    {!selected&&<header className="studio-top"><Link href={"/projects/"+project}>프로젝트로 돌아가기</Link><strong>디자인 스튜디오</strong>
      <div className="editor-actions"><button className="button secondary" disabled={!online||!canEdit} onClick={()=>setImporting("figma")}>Figma 프레임 가져오기</button><button className="button secondary" disabled={!canEdit} onClick={()=>setImporting("html")}>웹사이트 파일 가져오기</button></div>
    </header>}
    {error&&<p className="error page" role="alert">{error} <button className="button secondary" onClick={()=>{setError("");setReload(n=>n+1);}}>다시 시도</button></p>}
    {!error&&!screens&&<p className="page" role="status">작업 화면을 불러오는 중…</p>}
    {screens?.length===0&&<section className="empty panel page"><h1>첫 화면을 가져오세요</h1><p>Figma 프레임이나 웹사이트 파일을 가져오면 이곳에서 편집할 수 있어요.</p></section>}
    {importing&&<Modal title={importing==="figma"?"Figma 프레임 가져오기":"웹사이트 파일 가져오기"} close={()=>setImporting(undefined)}>
      {importing==="figma"?<FigmaImport project={project}/>:<WebsiteUpload projectId={project} online={online} storageReady={Boolean(status?.storage)} onImage={()=>setImporting(undefined)}/>}
    </Modal>}
    {screens?.filter(s=>visited.includes(s.id)).map(s=><div key={s.id} hidden={s.id!==selected}>
      {s.kind==="figma"?<FigmaStudio project={project} scan={s.id} initialIssue={s.id===target?item:undefined} navigation={nav()}/>:
        s.kind==="html"?<WebsiteStudio projectId={project} workId={s.id} context={{}} online={online} navigation={nav()}/>:
        <ImageResult inStudio canEdit={canEdit} navigation={nav()} project={project} scan={s.id} titles={titles} initialItem={s.id===target?item??0:0} initialZoom={100}/>}
    </div>)}
  </div>;
}

