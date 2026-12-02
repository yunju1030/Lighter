"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StudioTabs, StudioToolbar, useExportDialog, useStudioPanels } from "./editor/stitch-studio";
import { StitchDemoCanvas } from "./stitch-templates";
import { downloadZip } from "./website/archive";

type DemoEdit = { aligned:boolean; copy:string; large:boolean };
const original: DemoEdit = { aligned:false,copy:"나중에 결정하기",large:false };
const storageKey = "lighter.membership-demo.v1";

export function DemoStudio({ comparison }: { comparison?: "before"|"after" }) {
  const panels = useStudioPanels();
  const [history,setHistory] = useState<DemoEdit[]>([original]);
  const [index,setIndex] = useState(0);
  const [compared,setCompared] = useState(comparison);
  const [draft,setDraft] = useState<DemoEdit>();
  const [issue,setIssue] = useState<"defer"|"fee">("defer");
  const [tab,setTab] = useState<"review"|"ai">("review");
  const [zoom,setZoom] = useState(100);
  const [markers,setMarkers] = useState(true);
  const [status,setStatus] = useState("예시 프로젝트");
  const current = history[index];
  const displayed = draft ?? (compared === "after" ? {...current,aligned:true,large:true} : compared === "before" ? original : current);
  useEffect(()=>{
    try {
      const item = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Partial<DemoEdit> | null;
      if (item && typeof item.copy==="string" && typeof item.large==="boolean" && typeof item.aligned==="boolean") {
        setHistory([{ copy:item.copy.slice(0,60),large:item.large,aligned:item.aligned }]);
      }
    } catch { setStatus("예시 변경을 읽을 수 없어요."); }
  },[]);
  function persist(edit: DemoEdit) {
    try { localStorage.setItem(storageKey,JSON.stringify(edit));setStatus("변경 저장됨"); }
    catch { setStatus("브라우저에 저장할 수 없어요."); }
  }
  function apply(edit: DemoEdit) {
    setHistory([...history.slice(0,index+1),edit]);
    setIndex(index+1);
    setDraft(undefined);
    setCompared(undefined);
    persist(edit);
  }
  function go(next: number) {
    setIndex(next);setDraft(undefined);setCompared(undefined);persist(history[next]);
  }
  function focus(which: "defer"|"fee") {
    setIssue(which);setTab("review");panels.openRight();
  }
  function download() {
    const page = document.implementation.createHTMLDocument("모아 멤버십 안내");
    page.documentElement.lang="ko";
    const meta = page.createElement("meta");meta.setAttribute("charset","UTF-8");page.head.prepend(meta);
    const style = page.createElement("style");
    style.textContent = "body{margin:0;background:#f4f7fb;color:#0f172a;font:16px/1.6 system-ui,sans-serif;display:grid;min-height:100vh;place-items:center}article{box-sizing:border-box;width:min(440px,calc(100% - 32px));background:white;padding:24px;border:1px solid #cbd5e1;border-radius:16px}header,footer{display:flex;justify-content:space-between;gap:8px}small{color:#1d4ed8}button{border:1px solid #cbd5e1;background:white;border-radius:8px;padding:12px;color:inherit;flex:1}footer button:last-child{background:#1d4ed8;color:white}";
    page.head.append(style);
    const frame = page.createElement("article");
    page.body.append(frame);
    frame.innerHTML = "<header><small>모아 멤버십 안내</small></header><h1></h1><p>다음 결제일부터 멤버십 월 회비가 4,900원에서 7,890원으로 변경됩니다.</p><footer></footer>";
    frame.querySelector("h1")!.textContent = current.aligned ? "월 회비가 7,890원으로 변경됩니다" : "더 많은 혜택으로 계속 이용하세요";
    const later = page.createElement("button");
    later.textContent = current.copy || original.copy;
    later.style.fontSize=current.large?"14px":"12px";
    const agree = page.createElement("button");
    agree.textContent = current.aligned ? "변경에 동의하기" : "동의하고 계속하기";
    frame.querySelector(current.aligned?"footer":"header")!.append(later);
    frame.querySelector("footer")!.append(agree);
    downloadZip(new Blob(["<!doctype html>",page.documentElement.outerHTML],{type:"text/html;charset=utf-8"}),"membership_popup-lighter.html");
  }
  const exportDialog = useExportDialog({title:"수정된 디자인 내보내기",format:"단일 HTML",children:"membership_popup-lighter.html",download});
  return <div className="stitch">
    <StudioToolbar name="membership_popup.html" status={status} toggleLeft={panels.toggleLeft} toggleRight={panels.toggleRight}
      undo={index>0?()=>go(index-1):undefined} redo={index<history.length-1?()=>go(index+1):undefined} exportWork={draft?undefined:exportDialog.open} />
    {exportDialog.view}
    <div className="stitch-studio-layout" data-left={panels.left} data-right={panels.right}>
      <aside className="findings">
        <h2 className="text-title-md mb-3">화면 및 프레임</h2>
        <button className="finding" aria-pressed="true" onClick={()=>focus("defer")}>01 멤버십 안내 팝업</button>
        <h2 className="text-title-md mt-6 mb-3">발견 항목</h2>
        <div className="finding-list">
          <button className="finding" aria-pressed={issue==="defer"} onClick={()=>focus("defer")}><strong><span className="mark">{current.aligned?"✓":"?"}</span> 유보 선택지 가시성</strong><small>잘못된 계층구조</small></button>
          <button className="finding" aria-pressed={issue==="fee"} onClick={()=>focus("fee")}><strong><span className="mark">!</span> 월 회비 변경 안내</strong><small>중요 정보 표시</small></button>
        </div>
        <Link className="library-link mt-6" href="/projects/example/studio">오후상점 예시 열기</Link>
      </aside>
      <main className="canvas studio-dots stitch-demo-canvas" aria-label="모아 멤버십 예시 캔버스">
        <p className="bg-light-surface border border-light-outline-variant rounded-full px-3 py-1 text-label-sm shadow-sm">웹 요소 편집 모드 · 멤버십 안내 팝업</p>
        <StitchDemoCanvas applied={displayed.aligned} markers={markers} zoom={zoom} copy={displayed.copy} large={displayed.large} editing={Boolean(draft)}
          setCopy={(copy)=>setDraft({...displayed,copy})} setLarge={(large)=>setDraft({...displayed,large})}
          review={()=>focus("defer")} fee={()=>focus("fee")} align={()=>setDraft({...displayed,aligned:true,large:true})}
          save={()=>apply({...displayed,copy:displayed.copy.trim()||original.copy})} close={()=>setDraft(undefined)} />
        <div className="inline-flex flex-wrap items-center justify-center gap-gutter-sm bg-light-surface border border-light-outline-variant rounded-full px-3 py-1.5 text-label-sm shadow-sm">
          <button className="w-7 h-7 text-center" aria-label="축소" onClick={()=>setZoom(Math.max(70,zoom-10))}>−</button>
          <span className="font-mono">{zoom}%</span>
          <button className="w-7 h-7 text-center" aria-label="확대" onClick={()=>setZoom(Math.min(140,zoom+10))}>+</button>
          <button className="px-2 py-1" onClick={()=>setZoom(100)}>화면에 맞추기</button>
          <button className="bg-light-surface-container rounded px-2 py-1" aria-pressed={markers} onClick={()=>setMarkers(!markers)}>마커 표시 {markers?"켜짐":"꺼짐"}</button>
        </div>
      </main>
      <aside className="evidence" data-tab={tab}>
        <div className="stitch-selected-element"><small>선택한 요소 · 멤버십 팝업</small><strong>{issue==="defer"?displayed.copy:"월 회비 변경 안내"}</strong></div>
        <StudioTabs value={tab} select={setTab}/>
        <div className="stitch-panel-review">
          <h2 className="text-title-md">{issue==="defer"?"오도형 다크패턴 · 잘못된 계층구조":"방해형 다크패턴 · 숨겨진 정보"}</h2>
          <section className="change"><h3>화면에서 관찰한 점</h3><p>{issue==="defer"?"동의 버튼은 중앙에 크게 표시되고, 결정을 미루는 버튼은 팝업 우측 상단에 작게 표시돼요.":"회비 변경 날짜와 가격이 혜택 소개 문구에 섞여 있어요."}</p></section>
          <Link className="library-link" href={"/library/"+(issue==="defer"?"4":"11")+"?from=demo"}>관련 유형 보기</Link>
          {compared ? <>
            <div className="tabs" role="group" aria-label="수정 전후 비교">
              <button aria-pressed={compared==="before"} onClick={()=>setCompared("before")}>수정 전</button>
              <button aria-pressed={compared==="after"} onClick={()=>setCompared("after")}>수정 후</button>
            </div>
            <button className="button primary" onClick={()=>apply({...current,aligned:true,large:true})}>이 개선안 적용</button>
            <button className="button secondary" onClick={()=>setCompared(undefined)}>관찰로 돌아가기</button>
          </> : <button className="button primary" onClick={()=>setCompared("after")}>개선안 확인하기</button>}
          <button className="button secondary" onClick={()=>setDraft(displayed)}>직접 편집</button>
        </div>
        <div className="stitch-panel-ai"><p>원본 파일을 가져오면 선택한 요소와 검사 결과를 바탕으로 AI 상담을 사용할 수 있어요.</p><Link className="button primary" href="/projects/new">프로젝트 시작하기</Link></div>
      </aside>
    </div>
  </div>;
}
