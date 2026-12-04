"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookOpen, CodeXml, Download, Eye, FolderOpen, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState,type ReactNode } from "react";
import { downloadZip, openSite, readPage, type WebsiteWork } from "./archive";
import { editedSiteFiles, exportSite } from "./export";
import { StudioTabs, StudioToolbar, useExportDialog, useStudioPanels } from "../editor/stitch-studio";
import { EvidenceSearch } from "../editor/evidence-search";
import { JourneyPanel } from "./journey-panel";
import { inspectPage, type Finding } from "./inspection";
import { createPreview } from "./preview";
import { editHtml,htmlTargets } from "./edit";
import { useDesignState } from "../editor/state";
import { StudioAI } from "../editor/ai";
import { ElementPanel } from "../editor/components";
import { useInspectionMarkers } from "../editor/inspection-markers";
import { projectStudioHref, rememberReviewLocation } from "../editor/routes";
import { ruleFor, ruleImpact } from "../inspection-rules";
import { changeFinding, loadWork } from "./storage";
import { accountCall, AccountError, cloudWork, Discussion, type Role } from "../account";
import { AiFindingDetail, AiFindingList, aiTypeTitles, matchesRule, useAiReview } from "./ai-review";
import { placeAiFindings } from "./ai-targets";
import { CompareDialog, FindingPopover, type PopoverInfo } from "./finding-popover";
import type { ElementEdit } from "../editor/edits";

const lawLink = { label: "전자상거래법 제21조의2", url: "https://www.law.go.kr/법령/전자상거래등에서의소비자보호에관한법률" };
const describeEdit = (edit: ElementEdit) => [edit.text !== undefined && `문구를 "${edit.text}"(으)로`, edit.fontSize && `글자 크기를 ${edit.fontSize}px로`,
  edit.color && `글자색을 ${edit.color}로`, edit.unchecked && "기본 체크를 해제"].filter(Boolean).join(", ") + " 바꿔요.";

export type WebsiteView = "original" | "proposed" | "working";

export type ReviewContext = { page?: string; finding?: string; view?: WebsiteView };
type ReviewProps = { projectId: string; workId: string; context: ReviewContext; online?: boolean; saved?: boolean; navigation?:ReactNode; sample?: boolean };
type Work = WebsiteWork & { revision?: number; role?: Role };
const noChanges: string[] = [];

export function WebsiteStudio({ projectId, workId, context, online, saved,navigation,sample }: ReviewProps) {
  const [work, setWork] = useState<Work>();
  const [status, setStatus] = useState("검사 작업 불러오는 중…");
  const [failed,setFailed] = useState(false);
  const [reload,setReload] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!sample) return online ? cloudWork(projectId, workId) : loadWork(projectId, workId);
      const response = await fetch("/samples/studio-pass.zip");
      if (!response.ok) throw new Error("Sample unavailable");
      const bundle = await openSite(new File([await response.blob()], "studio-pass.zip"));
      return { ...bundle, id: workId, projectId, entry: bundle.pages[0], applied: {}, created: "" };
    };
    load().then(
      (record) => {
        if (!active) return;
        setWork(record);
        if (!record) setStatus("이 브라우저에서 검사 작업을 찾을 수 없어요.");
      },
      (error) => { if (active) { setFailed(true); setStatus(error instanceof AccountError ? error.message : "검사 작업을 읽을 수 없어요."); } },
    );
    return () => { active = false; };
  }, [projectId, workId, online, reload, sample]);

  if (work?.id === workId && work.projectId === projectId) return <Review key={workId} work={work} context={context} online={online} saved={saved} navigation={navigation} sample={sample} />;
  return <><WebsiteHeader projectId={projectId} /><main className="wrap page"><div className="panel empty" role="status">{status}{failed && <button className="button secondary" onClick={() => { setFailed(false); setStatus("검사 작업 불러오는 중…"); setReload((value) => value + 1); }}>다시 시도</button>}</div></main></>;
}

function WebsiteHeader({ projectId, name, exportWork, disabled }: {
  projectId: string; name?: string; exportWork?: () => void; disabled?: boolean;
}) {
  return <header className="studio-top"><div><Link href={"/projects/" + projectId}>프로젝트로 돌아가기</Link>
    {name && <><span className="muted" aria-hidden="true">|</span><span className="mono">{name}</span></>}</div>
    {exportWork && <button className="button primary" onClick={exportWork} disabled={disabled}><Download size={17} />ZIP 다운로드</button>}
  </header>;
}

function Review({ work, context, online, saved,navigation,sample }: { work: Work; context: ReviewContext; online?: boolean; saved?: boolean;navigation?:ReactNode;sample?:boolean }) {
  const panels = useStudioPanels();
  const search = useSearchParams();
  // Browser Back can restore a cached page payload after the review URL was updated.
  const restore = !navigation || search.get("screen") === work.id;
  const initialPage = (restore && search.get("page")) || context.page;
  const initialFinding = (restore && search.get("finding")) || context.finding;
  const requestedView = restore && search.get("view");
  const initialView = requestedView === "original" || requestedView === "proposed" || requestedView === "working"
    ? requestedView : context.view ?? "working";
  const [tab,setTab] = useState<"review"|"ai">("review");
  const [interact, setInteract] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const [page, setPage] = useState(initialPage && work.pages.includes(initialPage) ? initialPage : work.entry);
  const [selected, setSelected] = useState(initialFinding);
  const [view, setView] = useState<WebsiteView>(initialView);
  const [applied, setApplied] = useState(work.applied);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(saved ? "원본과 검사 결과를 저장했어요." : "");
  const [revision,setRevision] = useState(work.revision ?? 0);
  const [stale,setStale] = useState(false);
  const [retryChange,setRetryChange] = useState(false);
  const canEdit = work.role !== "viewer";
  const design=useDesignState(work.projectId,work.id,"html",Boolean(online));
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<{ revision: number; created: string; author: string | null }[]>([]);
  const [historyError, setHistoryError] = useState(false);
  useEffect(() => {
    if (!online || !showHistory) return;
    let active = true;
    accountCall<typeof history>("design:history", { project: work.projectId, target: work.id, kind: "html" })
      .then(items => { if (active) { setHistory(items); setHistoryError(false); } },
        () => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, [online, showHistory, work.projectId, work.id, design.stored.revision]);
  const [element,setElement]=useState<string>();
  const [anchors, setAnchors] = useState<{ page: string; ids: string[] }>();
  useEffect(() => {
    if (!online) return;
    let active = true;
    async function loadAnchors() {
      try {
        const ids = await accountCall<string[]>("message:anchors", { project: work.projectId, file: work.id, page });
        if (active) setAnchors(previous => previous?.page === page && previous.ids.join(",") === ids.join(",") ? previous : { page, ids });
      } catch { /* Keep existing pins during a transient error. */ }
    }
    void loadAnchors();
    const timer = window.setInterval(loadAnchors, 6000);
    return () => { active = false; window.clearInterval(timer); };
  }, [online, work.projectId, work.id, page]);
  const [zoom,setZoom]=useState(100);
  const frame=useRef<HTMLIFrameElement>(null);
  const scroll=useRef<[number,number]>([0,0]);
  const [channel]=useState(()=>crypto.randomUUID());
  const markers = useInspectionMarkers();
  const ai = useAiReview(work, Boolean(online));
  const [aiIndex,setAiIndex] = useState<number | undefined>(() => {
    const index = initialFinding?.match(/^ai-(\d+)$/)?.[1];
    return index === undefined ? undefined : Number(index);
  });
  const aiItem = aiIndex===undefined ? undefined : ai.review?.findings[aiIndex];
  const [popover,setPopover] = useState<{kind:"rule";id:string}|{kind:"ai";index:number}>();
  const [compare,setCompare] = useState(false);
  useEffect(()=>{
    const onMessage=(event:MessageEvent)=>{
      if(event.source!==frame.current?.contentWindow||event.data?.channel!==channel)return;
      if(Array.isArray(event.data.scroll)&&event.data.scroll.length===2&&event.data.scroll.every(Number.isFinite)){scroll.current=event.data.scroll;return;}
      if (typeof event.data.page === "string" && work.pages.includes(event.data.page)) { openPage(event.data.page); return; }
      if(typeof event.data.finding==="string"){
        const id:string=event.data.finding;setElement(undefined);setCompare(false);
        if (id.startsWith("comment-")) {
          setElement(id.slice("comment-".length)); setSelected(undefined); setAiIndex(undefined);
          setPopover(undefined); setTab("review"); panels.openRight();
        } else if(id.startsWith("ai-")){const index=Number(id.slice(3));setAiIndex(index);setSelected(undefined);setPopover({kind:"ai",index});}
        else{setSelected(id);setAiIndex(undefined);setPopover({kind:"rule",id});}
        return;
      }
      if(event.data.id===null||typeof event.data.id==="string"){setElement(event.data.id??undefined);setSelected(undefined);setAiIndex(undefined);setPopover(undefined);}
    };
    window.addEventListener("message",onMessage);
    return()=>window.removeEventListener("message",onMessage);
  },[channel, work.pages]);

  const inspection = useMemo(() => {
    try {
      const source = readPage(work, page);
      const result = inspectPage(source);
      if (!sample || page !== "manage.html") return { source, ...result };
      const targets = htmlTargets(source).targets;
      const sampleMarkers = [
        ["button #open-cancel", "해지 진입점이 모호해요.", "버튼 문구만으로 멤버십 해지로 이동하는지 예측하기 어려워요."],
        ["a #confirm-cancel", "해지 선택에 죄책감을 유도해요.", "해지를 혜택 포기로 표현하면 의사결정에 부담을 줄 수 있어요."],
      ].flatMap(([name, label, reason]): Finding[] => {
        const target = targets.find(item => item.name === name);
        if (!target?.part) return [];
        return [{ id: "sample-" + target.id, typeId: "10", severity: "yellow", ruleVersion: "studio-pass",
          label, reason, context: target.part.value, price: "", location: name,
          line: target.loc.startLine, column: target.loc.startCol, offset: Number(target.id) }];
      });
      return { source, ...result, findings: [...result.findings, ...sampleMarkers] };
    } catch (problem) {
      return { source: "", findings: [], limitation: problem instanceof Error ? problem.message : "HTML을 읽을 수 없어요." };
    }
  }, [work, page, sample]);
  const finding = inspection.findings.find((item) => item.id === selected) ?? inspection.findings.find(item=>String(item.offset)===element);
  const rule = finding && ruleFor(finding.typeId);
  const pageChanges = Object.hasOwn(applied, page) ? applied[page] : noChanges;
  const isApplied = Boolean(finding && (pageChanges.includes(finding.id)||design.edits[page]?.[String(finding.offset)]?.unchecked));
  const changeCount = Object.values(applied).reduce((total, entries) => total + entries.length, 0);
  const layers=useMemo(()=>inspection.limitation?[]:htmlTargets(inspection.source).targets.filter(item=>item.part||item.unchecked),[inspection]);
  const target=layers.find(item=>item.id===element);
  const [aiPreview,setAiPreview]=useState<{id:string;text:string}>();
  useEffect(()=>{setAiPreview(undefined);},[element,page,view,design.edits]);
  const transient=aiPreview&&aiPreview.id===element?aiPreview:undefined;
  const activeEdits=Object.hasOwn(design.edits,page)?design.edits[page]:undefined;
  const aiFindings = ai.review?.findings;
  const placements = useMemo(()=>inspection.limitation?[]:placeAiFindings(inspection.source,page,aiFindings??[]),[inspection,page,aiFindings]);
  const editApplied = (fix:{target:string;edit:ElementEdit}) => {
    const current = activeEdits?.[fix.target];
    return Boolean(current) && Object.entries(fix.edit).every(([key,value]) => current![key as keyof ElementEdit] === value);
  };
  const preview = useMemo(() => {
    if (inspection.limitation) return;
    const nextChanges = view === "original" ? [] : view === "proposed" && finding?.patch ? [...pageChanges, finding.id] : pageChanges;
    const edited=editHtml(inspection.source,view==="original"?{}:transient?{...activeEdits,[transient.id]:{...activeEdits?.[transient.id],text:transient.text}}:activeEdits??{},inspection.findings.filter(item=>item.patch&&nextChanges.includes(item.id)).map(item=>String(item.offset)));
    const selected=element??(finding?String(finding.offset):undefined);
    const checked = view==="original" ? inspection : inspectPage(edited.html);
    const active = new Set(checked.findings.map(item=>item.typeId+":"+(view==="original"?item.offset:edited.offsets.get(item.offset))));
    const visible = inspection.findings.filter(item=>(item.id.startsWith("sample-") || active.has(item.typeId+":"+item.offset))&&(item.severity==="red"?markers.red:markers.yellow))
      .map(item=>({id:item.id,target:String(item.offset),summary:item.label+" · "+item.reason,severity:item.severity}));
    // AI 검토 결과도 정확한 요소에 마커로 (규칙 마커와 같은 요소면 규칙 마커 하나만, 이미 적용한 수정안은 숨김)
    const taken = new Set(visible.map(item=>item.target));
    const aiMarkers = view==="original" ? [] : placements.flatMap(place=>{
      const item = aiFindings?.[place.index];
      if(!item||taken.has(place.target)||!(item.severity==="red"?markers.red:markers.yellow))return [];
      const current = activeEdits?.[place.target];
      if(place.edit&&current&&Object.entries(place.edit).every(([key,value])=>current[key as keyof ElementEdit]===value))return [];
      taken.add(place.target);
      return [{id:"ai-"+place.index,target:place.target,summary:(aiTypeTitles[item.typeId]??item.typeId)+" · "+item.title,severity:item.severity}];
    });
    return {...createPreview(edited.html,work,page,undefined,[],{offsets:edited.offsets,selected,channel,interact,sample,scroll:scroll.current,markers:[...visible,...aiMarkers, ...(anchors?.page === page ? anchors.ids.map(id => ({ id: "comment-" + id, target: id, summary: "요소 댓글", severity: "comment" })) : [])]}),
      recheck: checked.limitation ? undefined : checked.findings.length};
  }, [inspection, work, page, finding, view, pageChanges, activeEdits,element,channel,transient,markers.red,markers.yellow,placements,aiFindings, interact, sample, anchors]);
  const settings = new URLSearchParams({ page, view });
  if (finding) settings.set("finding", finding.id);
  else if (aiIndex !== undefined) settings.set("finding", "ai-" + aiIndex);
  const query = new URLSearchParams(settings);
  query.set("from", "website");
  query.set("project", work.projectId);
  query.set("work", work.id);
  if (navigation) query.set("studio", "1");
  if (online) query.set("account","1");
  if (sample) {
    query.set("from", "studio-pass");
    query.delete("project");
    query.delete("work");
  }
  const rememberReview = () => rememberReviewLocation(settings, navigation ? { id: work.id, kind: "html" } : undefined);

  function openPage(next: string) {
    setPage(next); setSelected(undefined); setElement(undefined); setAiIndex(undefined);
    setPopover(undefined); setCompare(false); scroll.current = [0,0];
    setView("working"); setMessage(""); setError(""); setRetryChange(false);
  }

  async function shareReview() {
    const url = new URL(projectStudioHref(work.projectId, work.id, "html"), window.location.origin);
    settings.forEach((value, key) => url.searchParams.set(key, value));
    try {
      await navigator.clipboard.writeText(url.href);
      setShareStatus("프로젝트 권한이 있는 팀원이 열 수 있는 링크를 복사했어요.");
    } catch {
      setShareStatus("링크를 복사하지 못했어요.");
    }
  }

  // 마커 팝업에 보여 줄 근거와, 이 항목에 바로 적용할 수 있는 수정
  type PopoverData = { info: PopoverInfo; fix?: { target: string; edit: ElementEdit }; change: string; codeBefore?: string; codeAfter?: string };
  let pop: PopoverData | undefined;
  if (popover?.kind === "rule") {
    const item = inspection.findings.find((entry) => entry.id === popover.id);
    const itemRule = item && ruleFor(item.typeId);
    if (item) {
      const fix = item.patch ? { target: String(item.offset), edit: { unchecked: true } as ElementEdit } : undefined;
      pop = { fix, change: "이 체크박스의 HTML 기본 선택을 해제해요.", info: {
        key: item.id, severity: item.severity, source: "규칙 검사", title: itemRule?.title ?? item.label, reason: item.reason, impact: ruleImpact(item.typeId),
        links: itemRule ? [{ label: itemRule.classification + " · " + itemRule.locator, url: itemRule.url }] : [],
        canFix: Boolean(fix) && canEdit, applied: Boolean(fix && (pageChanges.includes(item.id) || editApplied(fix))) } };
    }
  } else if (popover?.kind === "ai") {
    const item = aiFindings?.[popover.index];
    const place = placements.find((entry) => entry.index === popover.index);
    if (item) {
      const fix = place?.edit ? { target: place.target, edit: place.edit } : undefined;
      const links = [lawLink, { label: "공정위 다크패턴 가이드라인", url: ruleFor("10")!.url }];
      if (/^\d+$/.test(item.typeId)) links.push({ label: "라이브러리에서 유형 보기", url: "/library/" + item.typeId + "?" + query });
      pop = { fix, codeBefore: item.quote, codeAfter: item.after,
        change: (fix ? describeEdit(fix.edit) + " " : "") + (item.proposal ? "제안: " + item.proposal : ""),
        info: { key: "ai-" + popover.index, severity: item.severity, source: matchesRule(item, page, inspection.findings) ? "규칙·AI 일치" : "AI 검토 (Claude)",
          title: aiTypeTitles[item.typeId] ?? item.title, reason: item.observation || item.title, impact: item.impact, links,
          note: item.remedy === "remove" ? "거짓 표시 자체인 유형이라 다듬는 대신 제거를 권장해요. " + item.proposal : place ? undefined : "이 항목은 원본 화면의 위치를 특정하지 못했어요.",
          canFix: Boolean(fix) && canEdit, applied: Boolean(fix && editApplied(fix)) } };
    }
  }
  let compareView: { before: string; after: string } | undefined;
  if (compare && pop?.fix && !inspection.limitation) {
    try {
      const checks = inspection.findings.filter((item) => item.patch && pageChanges.includes(item.id)).map((item) => String(item.offset));
      const base = activeEdits ?? {};
      const before = editHtml(inspection.source, base, checks).html;
      const after = editHtml(inspection.source, { ...base, [pop.fix.target]: { ...base[pop.fix.target], ...pop.fix.edit } }, checks).html;
      compareView = { before: createPreview(before, work, page, undefined, []).html, after: createPreview(after, work, page, undefined, []).html };
    } catch { compareView = undefined; }
  }
  function applyFix() {
    if (!pop?.fix || !canEdit) return;
    if (popover?.kind === "rule") void update(true);
    else design.change(page, pop.fix.target, pop.fix.edit);
    setCompare(false); setView("working");
    setMessage("수정안을 적용했어요. 팝업의 실행 취소로 되돌릴 수 있어요.");
  }
  function undoFix() {
    if (!pop?.fix || !canEdit) return;
    if (popover?.kind === "rule") void update(false);
    else design.removeMany(page, pop.fix.target, Object.keys(pop.fix.edit) as (keyof ElementEdit)[]);
    setMessage("수정안 적용을 취소했어요.");
  }

  async function update(apply: boolean) {
    if (!finding?.patch || busy || stale || !canEdit) return;
    if(apply){design.change(page,String(finding.offset),{unchecked:true});setView("working");return;}
    if(design.edits[page]?.[String(finding.offset)]?.unchecked){design.remove(page,String(finding.offset),"unchecked");return;}
    setBusy(true);
    setError("");
    setMessage("");
    setRetryChange(false);
    try {
      if (online) {
        const result = await accountCall<{ applied: WebsiteWork["applied"]; revision:number }>("change", { project:work.projectId,file:work.id,page,finding:finding.id,apply,revision });
        setApplied(result.applied); setRevision(result.revision);
      } else setApplied(await changeFinding(work.id, page, finding.id, apply));
      setView("working");
      setMessage(apply ? "작업 사본에 기본 선택 해제를 적용했어요." : "이 항목의 변경을 되돌렸어요.");
    } catch (problem) {
      if (problem instanceof AccountError && problem.status === 409) setStale(true);
      else setRetryChange(true);
      setError(problem instanceof AccountError ? problem.message : "변경을 저장할 수 없어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshVersion() {
    setBusy(true);
    try {
      const current = await accountCall<{ applied: WebsiteWork["applied"]; revision:number }>("work",{ project:work.projectId,file:work.id });
      setApplied(current.applied); setRevision(current.revision); setStale(false); setError(""); setMessage("최신 버전을 불러왔어요.");
    } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }

  const singleHtml = /\.html?$/i.test(work.name) && work.files.length === 1;
  async function exportWork() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const output = singleHtml
        ? new Blob([new Uint8Array(editedSiteFiles(work,applied,design.stored.edits)[0].bytes)], {type:"text/html;charset=utf-8"})
        : exportSite(work,applied,design.stored.edits);
      downloadZip(output, work.name.replace(/\.(?:zip|html?)$/i, "") + (singleHtml ? "-lighter.html" : "-lighter.zip"));
      setMessage("작업 사본 다운로드를 시작했어요.");
    } catch {
      setError("내보낼 파일을 만들 수 없어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const exportDisabled = busy||design.dirty||!design.ready||Boolean(transient);
  const exporter = useExportDialog({title:"수정된 디자인 내보내기",format:singleHtml?"단일 HTML":"웹 ZIP",
    children:singleHtml?work.name:<ul>{work.files.map(({path})=><li key={path}>{path}</li>)}</ul>,
    download:()=>void exportWork(),disabled:exportDisabled});
  const discussionAnchor = selected && finding ? finding.id : element !== undefined ? "element:" + element : finding?.id;
  return <div className="stitch">
    <StudioToolbar project={sample ? undefined : work.projectId} name={work.name} status={design.busy?"저장 중…":design.dirty?"저장 전":"저장됨"}
      undo={design.canUndo&&!design.busy?design.undo:undefined} redo={design.canRedo&&!design.busy?design.redo:undefined}
      toggleLeft={panels.toggleLeft} toggleRight={panels.toggleRight} exportWork={exportDisabled?undefined:exporter.open} />
    {exporter.view}
    {sample && <div className="website-frame-note"><strong>Studio Pass 샘플</strong><small>수정은 이 브라우저의 샘플 작업에 저장돼요.</small><Link href="/projects" className="button secondary">내 프로젝트</Link></div>}
    {!navigation && !sample && <div className="website-frame-note"><Link className="button secondary" href={projectStudioHref(work.projectId,work.id,"html")}>디자인 스튜디오로 이동</Link></div>}
    <main className="studio website-studio stitch-studio-layout" data-left={panels.left} data-right={panels.right}>
      <aside className="findings">{navigation}
        <div className="website-entry"><label htmlFor="studio-entry">검사 페이지</label>
          <select id="studio-entry" value={page} disabled={busy} onChange={event => openPage(event.target.value)}>{work.pages.map((path) => <option key={path}>{path}</option>)}</select></div>
        <JourneyPanel work={work} aiFindings={aiFindings} open={(path, marker) => {
          openPage(path); setSelected(marker); if (marker) panels.openRight();
        }} openAi={(path, index) => {
          openPage(path); setAiIndex(index); setPopover({ kind: "ai", index }); panels.openRight();
        }} />
        <h2>선택 화면의 레이어</h2><div className="studio-layer-list">{layers.map(layer=><button key={layer.id} className="finding" aria-pressed={element===layer.id} onClick={()=>{setElement(layer.id);setSelected(undefined);setAiIndex(undefined);setPopover(undefined);}}>{layer.part?.value.trim().slice(0,60)??layer.name}</button>)}</div>
        <div className="section-head"><h2>발견 항목</h2><span className={finding ? "badge warning" : "badge"}>{inspection.findings.length}개</span></div>
        <div className="finding-list">
          {inspection.findings.map((item) => <button key={item.id} className="finding" aria-pressed={finding?.id === item.id}
            onClick={() => { setSelected(item.id);setElement(String(item.offset)); setAiIndex(undefined); setPopover({kind:"rule",id:item.id}); setCompare(false); setView("working"); setMessage(""); setError(""); setRetryChange(false); setTab("review"); panels.openRight(); }} disabled={busy}>
            <strong>{item.severity==="red"?"!":"?"} {item.label}</strong>
            <small>{pageChanges.includes(item.id) ? "적용됨 · 금액 동작 미확인" : ruleFor(item.typeId)?.title}</small>
          </button>)}
          {!inspection.findings.length && <p className="muted">{inspection.limitation ? "이 페이지는 정적 검사 범위를 벗어나요." : "발견 0건"}</p>}
        </div>
        <AiFindingList ai={ai} page={page} rules={inspection.findings} selected={aiIndex} disabled={busy}
          select={(index)=>{setAiIndex(index);setSelected(undefined);setElement(undefined);setPopover({kind:"ai",index});setCompare(false);setTab("review");panels.openRight();}} />
      </aside>
      <section className="canvas website-canvas" aria-label="격리된 웹사이트 미리보기">
        <div className="preview-controls website-preview-controls">
          <span><Eye size={17} />격리된 미리보기</span>
          <div className="tabs" role="group" aria-label="미리보기 모드">
            <button aria-pressed={!interact} onClick={() => setInteract(false)}>요소 선택</button>
            <button aria-pressed={interact} onClick={() => setInteract(true)}>동선 실행</button>
          </div>
          <div className="tabs" role="group" aria-label="원본과 수정안 비교">
            <button aria-pressed={view === "original"} onClick={() => setView("original")}>원본</button>
            <button aria-pressed={view === "proposed"} onClick={() => setView("proposed")} disabled={!finding?.patch}>수정안</button>
            <button aria-pressed={view === "working"} onClick={() => setView("working")}>작업 사본</button>
          </div>
          {markers.controls}
        </div>
        {pop && !compare && <FindingPopover key={pop.info.key} info={pop.info} showFix={() => setCompare(true)} undo={undoFix}
          undoDisabled={busy || stale || design.busy} close={() => { setPopover(undefined); setCompare(false); }} />}
        {pop?.fix && compare && compareView && <CompareDialog title={pop.info.title} before={compareView.before} after={compareView.after}
          codeBefore={pop.codeBefore} codeAfter={pop.codeAfter} change={pop.change} apply={applyFix} close={() => setCompare(false)}
          applyDisabled={!canEdit || busy || stale || !design.ready || design.busy} />}
        {preview ? <>
          <div className="website-frame-note"><small>동선 실행 모드에서 문서 내부 링크를 따라갈 수 있어요. 업로드된 스크립트와 외부 요청은 차단돼요.</small>
            {view!=="original" && preview.recheck!==undefined && <small role="status">현재 미리보기 재검사 · {preview.recheck}건</small>}
            {preview.omitted && <small>외부에 있거나 ZIP에 없는 일부 리소스는 표시할 수 없어요.</small>}</div>
          <div className="tabs" role="group" aria-label="HTML 미리보기 확대"><button onClick={()=>setZoom(z=>Math.max(50,z-25))}>축소</button><button onClick={()=>setZoom(z=>Math.min(250,z+25))}>확대 · {zoom}%</button></div><div className="editor-frame-wrap"><iframe ref={frame} style={{zoom:zoom/100}} className="website-frame" title={page + " 미리보기"} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview.html} /></div>
        </> : <section className="empty panel website-preview-controls"><FolderOpen size={28} /><p>{inspection.limitation}</p>
          <Link className="button secondary" href={"/projects/" + work.projectId + "?scan=image"}>이미지 검사로 이동</Link>
        </section>}
      </section>
      <aside className="evidence" aria-label="선택한 요소, 속성, 관련 개선안" data-tab={tab}>
        <div className="stitch-selected-element"><small>선택한 요소</small><strong>{target?.name ?? finding?.label ?? page}</strong></div>
        <StudioTabs value={tab} select={setTab} />
        <div className="stitch-panel-review">
        <div className="editor-actions">
          <button className="button secondary" disabled={design.busy||!design.canUndo} onClick={design.undo}>되돌리기</button>
          <button className="button secondary" disabled={design.busy||!design.canRedo} onClick={design.redo}>다시 실행</button>
          {canEdit&&design.awaitingApproval&&<button className="button secondary" disabled={design.busy||view==="original"} onClick={design.approve}>미리보기 수정 승인</button>}
          {canEdit&&<button className="button primary" disabled={!design.dirty||design.awaitingApproval||design.busy||!design.ready||Boolean(transient)} onClick={()=>void design.save()}>Lighter 수정본 저장</button>}
        </div>
        {(design.status||design.dirty)&&<p role="status">{design.busy?"저장 중…":design.dirty?(design.awaitingApproval?"미리보기 · 승인 전":"승인한 수정 · 저장 전"):design.status}</p>}
        {design.remoteRevision && <p role="status">팀이 버전 {design.remoteRevision}을 저장했어요. 편집 중인 내용을 확인하고 최신 버전을 다시 열어 주세요.</p>}
        {online && <details onToggle={event => setShowHistory(event.currentTarget.open)}>
          <summary>저장 이력</summary>
          {historyError ? <p role="alert">저장 이력을 읽지 못했어요.</p> :
            <ul>{history.map(item => <li key={item.revision}>버전 {item.revision} · {item.author ?? "팀원"} · <time dateTime={item.created}>{new Date(item.created).toLocaleString("ko-KR")}</time></li>)}</ul>}
        </details>}
        {transient&&<p role="status">AI 제안 미리보기 · 작업 이력에 반영 전</p>}
        {target?<ElementPanel key={JSON.stringify([page,target.id,activeEdits?.[target.id]])} name={target.name} text={target.part?(activeEdits?.[target.id]?.text??target.part.value.trim()):undefined} allowColor={target.color} color={activeEdits?.[target.id]?.color} fontSize={activeEdits?.[target.id]?.fontSize} checkbox={target.unchecked&&!activeEdits?.[target.id]?.unchecked} disabled={!canEdit||!design.ready||design.busy||view==="original"} apply={edit=>{design.change(page,target.id,edit);setView("working");}}/>:<p className="muted">캔버스에서 요소를 클릭해 주세요.</p>}
        {aiItem ? <AiFindingDetail item={aiItem} libraryQuery={query.toString()} onLibraryNavigate={rememberReview} /> : finding ? <>
          <h2><span className="mark">{finding.severity==="red"?"!":"?"}</span>{rule?.title}</h2>
          <section><h3>관찰한 사실</h3><p>{finding.typeId==="3"||finding.severity==="red"?finding.reason:finding.label}</p></section>
          <section><h3>요소 위치</h3><p className="mono">{page}:{finding.line}:{finding.column}</p><p className="mono">{finding.location}</p></section>
          <section><h3>근거 문구</h3><p>{finding.label}{finding.price&&" · "+finding.price}</p>
            {finding.context && finding.context !== finding.label && <p className="muted evidence-context">주변 문구 · {finding.context}</p>}</section>
          <section><h3>{finding.severity==="red"?"사용자 영향":"예상 반응"}</h3><p>{ruleImpact(finding.typeId)}</p></section>
          {finding.severity==="red" && rule && <section><h3>근거 출처</h3><a href={rule.url}>{rule.classification} · {rule.document} {rule.locator}</a></section>}
          {finding.patch ? <>
            <section className="change"><h3>개선안</h3><p>이 체크박스의 HTML 기본 선택을 해제해요.</p></section>
            <section className="change needs-check"><h3><TriangleAlert size={15} aria-hidden="true" />금액 동작 미확인</h3>
              <p>내보낸 페이지의 새 구매 세션에서 초기 총액과 선택·해제 후 총액을 확인해 주세요. 결제 계산 코드는 보존됩니다.</p></section>
            {canEdit && (isApplied ? <button className="button secondary" disabled={busy || stale} onClick={() => void update(false)}><Undo2 size={17} />{retryChange ? "되돌리기 다시 시도" : "이 항목 되돌리기"}</button>
              : <button className="button primary" disabled={busy || stale} onClick={() => void update(true)}>{retryChange ? "저장 다시 시도" : "이 항목 적용하기"}</button>)}
          </> : finding.severity==="yellow" ? <section><h3>확인 질문</h3><p>{rule?.question}</p></section> :
            <section className="change"><h3>최소 수정안</h3><p>{finding.typeId==="forced-enrollment"?"광고 가입을 선택 사항으로 바꾸고 미선택 상태에서 결제할 수 있는지 확인해 주세요. 이 양식의 진행 조건은 스튜디오에서 직접 수정할 수 없어요.":"원래 가격과 문구를 유지하고 옵션이 미선택 상태로 시작하도록 바꿔 주세요."}</p></section>}
          {/^\d+$/.test(finding.typeId) && <Link className="library-link" href={"/library/"+finding.typeId+"?" + query} onNavigate={rememberReview}><BookOpen size={18} />관련 유형 보기</Link>}
        </> : <><h2><CodeXml size={19} />검사 범위</h2><p>HTML에 표시된 유료 옵션의 선택 상태를 확인합니다. 스크립트가 초기값을 설정하는 경우 실제 구매 화면에서 확인해 주세요.</p></>}
        {error && <p className="error" role="alert">{error}</p>}
        {busy && <p role="status">저장소에서 작업 중…</p>}
        {stale && <button className="button secondary" disabled={busy} onClick={() => void refreshVersion()}>최신 버전 불러오기</button>}
        {message && <p role="status">{message}</p>}
        {online && <p className="muted">계정 저장 버전 {revision + 1}{!canEdit && " · 보기 권한"}</p>}
        <EvidenceSearch key={aiItem?.typeId ?? finding?.typeId ?? "all"}
          initial={(aiItem?.typeId ?? finding?.typeId) === "10" ? "해지" : (aiItem ? aiTypeTitles[aiItem.typeId] : rule?.title) ?? ""}
          rule={aiItem?.typeId === "10" || finding?.typeId === "10" || sample ? "cancel_friction" : undefined} />
        {online && <div className="editor-actions"><button type="button" className="button secondary" onClick={() => void shareReview()}>작업물 링크 복사</button>
          {shareStatus && <small role="status">{shareStatus}</small>}</div>}
        {online && <Discussion key={page + "/" + (discussionAnchor ?? "")} project={work.projectId} file={work.id} page={page} finding={discussionAnchor} canEdit={canEdit} />}
        {changeCount > 0 && <p className="muted">ZIP에 반영할 변경 {changeCount}개</p>}
        </div>
        <div className="stitch-panel-ai">
          {online?<StudioAI key={JSON.stringify([page,element,activeEdits?.[element??""]?.text])} project={work.projectId} target={work.id} kind="html" page={page} frame={page} node={target?.id} name={target?.name} current={target?.part?(activeEdits?.[target.id]?.text??target.part.value.trim()):undefined} canEdit={canEdit&&view!=="original"&&design.ready&&!design.busy} preview={text=>setAiPreview(text!==undefined&&target?{id:target.id,text}:undefined)} apply={edit=>{if(target){design.change(page,target.id,edit);setView("working");}}}/>
            : <p>AI 상담은 계정 프로젝트에서 사용할 수 있어요.</p>}
        </div>
      </aside>
    </main>
  </div>;
}






