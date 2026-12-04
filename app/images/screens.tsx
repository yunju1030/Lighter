"use client";

import Link from "next/link";
import { EvidenceSearch } from "../editor/evidence-search";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, CheckCircle, Image as ImageIcon, Minus, Plus, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { accountBlob, accountCall, useAccount } from "../account";
import { imageHref, imageTypes, maxImageSize, validRegion, type ImageFinding, type ImageRegion, type ImageScan } from "./types";

import { cachedImage, cacheImage } from "./memory";
import { figmaStudioHref } from "../figma/studio";
import { FigmaFeedback } from "../figma/screens";
import { InspectionMarker, useInspectionMarkers } from "../editor/inspection-markers";
import { projectStudioHref, rememberReviewLocation } from "../editor/routes";
import { ruleFor } from "../inspection-rules";
import { drawOverlays, useImageOverlays } from "./overlay";
import { AnalysisScreen } from "../analysis-screen";
import { StudioTabs, StudioToolbar, useExportDialog, useStudioPanels } from "../editor/stitch-studio";
import { StudioAI } from "../editor/ai";

async function sendImage(action: "start" | "retry" | "save", project: string, file: File, scan?: string, region?: ImageRegion | null) {
  const data = new FormData();
  data.set("project",project);
  data.set("file",file);
  if (scan) data.set("scan",scan);
  if (region) data.set("region",JSON.stringify(region));
  return accountCall<ImageScan>("image:" + action, data);
}

function fileError(file: File) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name) || !imageTypes.some((type) => type === file.type)) return "PNG, JPG 또는 WebP 파일을 선택해 주세요.";
  if (!file.size || file.size > maxImageSize) return "10MB 이하의 PNG, JPG 또는 WebP 파일을 선택해 주세요.";
}

function useObjectUrl(blob: Blob | undefined) {
  const [preview,setPreview] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setPreview({ blob,url });
    return () => URL.revokeObjectURL(url);
  },[blob]);
  return preview?.blob === blob ? preview?.url : undefined;
}

export function ImageUpload({ project }: { project: string }) {
  const router = useRouter();
  const { status } = useAccount();
  const [file,setFile] = useState<File>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [partial,setPartial] = useState(false);
  const [area,setArea] = useState({ x:0, y:0, width:50, height:50 });
  const region = { x:area.x/100, y:area.y/100, width:area.width/100, height:area.height/100 };
  const areaValid = validRegion(region);
  const pending = useRef(false);
  const mounted = useRef(false);
  const preview = useObjectUrl(file);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; },[]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || pending.current || !status?.imageAnalysis || (partial && !areaValid)) return;
    pending.current = true;
    setBusy(true); setError("");
    try {
      const result = await sendImage("start",project,file,undefined,partial ? region : null);
      cacheImage(project,result.id,file);
      if (mounted.current) router.push(result.status === "complete"
        ? projectStudioHref(project,result.id,"image") : imageHref(project,result.id));
    } catch (cause) {
      setError((cause as Error).message || "검사를 시작하지 못했어요. 다시 시도해 주세요.");
      pending.current = false; setBusy(false);
    }
  }
  return <form className="upload-form" onSubmit={submit}>
    {busy && file && <AnalysisScreen name={file.name} preview={preview && <img src={preview} alt="분석하는 이미지" />} />}
    <p>쇼핑몰 스크린샷을 올려 의심 위치와 확인할 사실을 살펴보세요.</p>
    <div className="upload-area"><Upload size={24} aria-hidden="true" />
      <label htmlFor="image-scan-file">검사할 이미지</label>
      <input id="image-scan-file" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={busy}
        onChange={(event) => {
          setFile(undefined); setError("");
          const next = event.target.files?.[0];
          if (!next) return;
          const problem = fileError(next);
          if (problem) setError(problem);
          else setFile(next);
        }} />
      <small>PNG, JPG, WebP · 최대 10MB</small>
    </div>
    {preview && <div className="image-region-preview"><img src={preview} alt="검사 전 원본 이미지" onError={() => {
      setFile(undefined); setError("이미지를 열 수 없어요. 정상 파일인지 확인해 주세요.");
    }} />{partial && areaValid && <span aria-hidden="true" style={{ left:area.x+"%", top:area.y+"%", width:area.width+"%", height:area.height+"%" }} />}</div>}
    {file && <label><input type="checkbox" checked={partial} disabled={busy} onChange={(event)=>setPartial(event.target.checked)} /> 선택 영역만 분석</label>}
    {file && partial && <fieldset className="image-region-fields" disabled={busy}>
      <legend>원본의 왼쪽 위를 기준으로 입력 (%)</legend>
      {([[ "x", "왼쪽" ],[ "y", "위" ],[ "width", "너비" ],[ "height", "높이" ]] as const).map(([key,label]) =>
        <label key={key}>{label}<input type="number" min={key==="width"||key==="height"?1:0} max={100} required value={area[key]} onChange={(event)=>setArea({...area,[key]:Number(event.target.value)})} /></label>)}
      {!areaValid && <p role="alert">영역이 원본 이미지 안에 들어오도록 조정해 주세요.</p>}
    </fieldset>}
    <p className="muted">검사를 시작하면 이미지가 OpenRouter로 전송됩니다. {status?.storage ? "검사 후 프로젝트에 원본 저장을 시도합니다." : "비공개 파일 저장소가 설정되지 않아 원본은 저장되지 않습니다."}</p>
    {status && !status.imageAnalysis && <p role="status">서버에 OPENROUTER_API_KEY를 설정해 주세요.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary" disabled={!file || busy || !status?.imageAnalysis || (partial && !areaValid)}>{busy ? "이미지 검사 중…" : error && file ? "검사 다시 시도" : "검사 시작하기"}</button>
    {busy && <p role="status">화면 문구와 의심 위치를 확인하고 있어요.</p>}
  </form>;
}

const zoomLevels = [75,100,125,150,200,250,300];

export function ImageResult({ project, scan, initialItem, initialZoom, titles, inStudio, navigation, canEdit = true }: {
  project: string; scan: string; initialItem: number; initialZoom: number; titles: Record<string,string>; inStudio?: boolean; navigation?:ReactNode; canEdit?:boolean;
}) {
  const panels = useStudioPanels();
  const [tab,setTab] = useState<"review"|"ai">("review");
  const { status } = useAccount();
  const [record,setRecord] = useState<ImageScan>();
  const [local] = useState(() => cachedImage(project,scan));
  const [remote,setRemote] = useState<Blob>();
  const [loadError,setLoadError] = useState("");
  const [originalError,setOriginalError] = useState("");
  const [request,setRequest] = useState(0);
  const [imageRequest,setImageRequest] = useState(0);
  const [busy,setBusy] = useState(false);
  const search = useSearchParams();
  const restore = !inStudio || search.get("screen") === scan;
  const itemParam = restore ? search.get("item") : null;
  const zoomParam = restore ? search.get("zoom") : null;
  const restoredItem = itemParam !== null && /^\d{1,3}$/.test(itemParam) ? Number(itemParam) : initialItem;
  const restoredZoom = zoomParam !== null ? Number(zoomParam) : initialZoom;
  const [selected,setSelected] = useState(restoredItem);
  const [zoom,setZoom] = useState(zoomLevels.includes(restoredZoom) ? restoredZoom : 100);
  const viewport = useRef<HTMLDivElement>(null);
  const markers = useRef<Array<HTMLButtonElement | null>>([]);
  const filters = useInspectionMarkers();
  const [imageLoaded,setImageLoaded] = useState(false);
  const image = useObjectUrl(record ? local ?? remote : undefined);
  const findings = record?.findings ?? [];
  const selectedIndex = Number.isInteger(selected) && selected >= 0 && selected < findings.length ? selected : 0;
  const active = findings[selectedIndex];
  const originalImage = useRef<HTMLImageElement>(null);
  const overlayCanvas = useRef<HTMLCanvasElement>(null);
  const overlays = useImageOverlays(project,scan);
  const [overlayText,setOverlayText] = useState("");
  const [previewItem,setPreviewItem] = useState<number>();
  const [showOriginal,setShowOriginal] = useState(false);
  const [overlayError,setOverlayError] = useState("");
  const overlayPreview = previewItem === selectedIndex && Boolean(overlayText.trim());
  const setOverlayPreview = (value: boolean) => setPreviewItem(value ? selectedIndex : undefined);
  const draftOverlay = {
    ...(active ? { x:Math.max(0,Math.min(.7, active.x-.15)),y:Math.max(0,Math.min(.91,active.y-.045)),width:.3,height:.09 }
      : record?.region ?? {x:.25,y:.45,width:.5,height:.1}),
    text: overlayText.trim(),
  };
  const showOverlay = !showOriginal && (overlayPreview || overlays.items.length > 0);

  useEffect(() => {
    if (!showOverlay || !imageLoaded || !overlayCanvas.current || !originalImage.current) return;
    try {
      drawOverlays(overlayCanvas.current,originalImage.current,overlayPreview ? [...overlays.items,draftOverlay] : overlays.items);
    } catch {
      setOverlayError("수정 미리보기를 만들 수 없어요.");
    }
  });

  function downloadImage() {
    if (!originalImage.current || !overlays.items.length || !record) return;
    setOverlayError("");
    try {
      const canvas = document.createElement("canvas");
      drawOverlays(canvas,originalImage.current,overlays.items);
      canvas.toBlob((blob) => {
        if (!blob || blob.type !== record.mime) {
          setOverlayError("이 브라우저에서 원본 이미지 형식으로 내보낼 수 없어요.");
          return;
        }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = record.name.replace(/\.[^.]+$/,"") + "-lighter." + record.mime.split("/")[1];
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url),1000);
      },record.mime,.95);
    } catch {
      setOverlayError("수정 이미지를 내보낼 수 없어요.");
    }
  }

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function load() {
      try {
        const next = await accountCall<ImageScan>("image:status",{ project,scan });
        if (!active) return;
        setRecord(next); setLoadError("");
        if (next.status === "running") timer = window.setTimeout(load,1600);
      } catch (error) {
        if (active) setLoadError((error as Error).message || "검사 결과를 불러오지 못했어요.");
      }
    }
    void load();
    return () => { active = false; window.clearTimeout(timer); };
  },[project,scan,request]);

  useEffect(() => {
    if (!record?.stored || local) return;
    let active = true;
    accountBlob("image:original",{project,scan}).then(
      (blob) => { if (active) setRemote(blob); },
      (error) => { if (active) setOriginalError((error as Error).message || "원본 이미지를 불러오지 못했어요."); },
    );
    return () => { active = false; };
  },[record?.stored,local,project,scan,imageRequest]);

  useEffect(() => {
    const frame = viewport.current;
    const marker = markers.current[selectedIndex];
    if (!imageLoaded || !frame || !marker) return;
    const a = frame.getBoundingClientRect();
    const b = marker.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom || b.left < a.left || b.right > a.right) {
      frame.scrollTo({ top: frame.scrollTop + (b.top + b.height / 2 - a.top - a.height / 2), left: frame.scrollLeft + (b.left + b.width / 2 - a.left - a.width / 2) });
    }
  },[selectedIndex,zoom,imageLoaded,active]);

  async function again(action: "retry" | "save") {
    const source=record?.figma_source;
    if (busy || !local && !(action==="retry"&&source)) return;
    setBusy(true); setLoadError(""); setOriginalError("");
    try {
      const next = action==="retry"&&source ? await accountCall<ImageScan>("figma:inspect",{project,link:source.url,node:source.nodeId,retryScan:scan}) : await sendImage(action,project,local!,scan,action==="retry"?record?.region:null);
      setRecord(next);
      if (next.status === "running") setRequest((value) => value + 1);
    } catch (error) {
      setLoadError((error as Error).message || "작업을 완료하지 못했어요.");
    } finally { setBusy(false); }
  }
  function changeZoom(step: number) {
    setZoom((current) => zoomLevels[Math.min(zoomLevels.length - 1,Math.max(0,zoomLevels.indexOf(current) + step))]);
  }
  const exporter = useExportDialog({ title:"수정된 디자인 내보내기", format:"합성 이미지", children:record?.name,
    download:downloadImage, disabled:!imageLoaded||!overlays.items.length });
  return <div className="stitch">
    {inStudio ? <StudioToolbar project={project} name={record?.name}
      status={overlays.status || (record?.status==="complete"?"결과 저장됨":undefined)}
      undo={overlays.canUndo?()=>overlays.move(-1):undefined} redo={overlays.canRedo?()=>overlays.move(1):undefined}
      toggleLeft={panels.toggleLeft} toggleRight={panels.toggleRight} exportWork={imageLoaded&&overlays.items.length?exporter.open:undefined} />
    : <header className="studio-top image-top"><div><Link href={"/projects/" + project}>프로젝트로 돌아가기</Link>{record && <><span className="muted" aria-hidden="true">|</span><span className="mono">{record.name}</span></>}</div>
      {record?.status === "complete" && <div><span className="badge">결과 저장됨</span><span className={record.stored ? "badge" : "badge warning"}>{record.stored ? "원본 저장됨" : "원본 미저장"}</span></div>}
    </header>}
    {inStudio && exporter.view}
    <main className={"image-review"+(inStudio?" stitch-studio-layout":"")} data-left={panels.left} data-right={panels.right}>
      {inStudio && <aside className="findings">{navigation}<h2>발견 항목</h2><div className="finding-list">
        {findings.map((item,index)=><button key={index} className="finding" aria-pressed={selectedIndex===index} onClick={()=>{setSelected(index);setTab("review");panels.openRight();}}>{titles[item.typeId] ?? item.element}</button>)}
      </div></aside>}
      <section className="image-canvas" aria-label="이미지 검사 미리보기">
        <div className="preview-controls image-controls"><span><ImageIcon size={18} />원본 이미지</span>
          <div className="tabs image-zoom" role="group" aria-label="이미지 확대 및 축소">
            <button aria-label="축소" disabled={!image || zoom === zoomLevels[0]} onClick={() => changeZoom(-1)}><Minus size={16} /></button>
            <button aria-label="확대율 초기화" disabled={!image} onClick={() => setZoom(100)}>{zoom}%</button>
            <button aria-label="확대" disabled={!image || zoom === zoomLevels.at(-1)} onClick={() => changeZoom(1)}><Plus size={16} /></button>
          </div>
          {filters.controls}
        </div>
        {image ? <div className="image-viewport" ref={viewport}><div className="image-sheet" style={{ width: zoom + "%" }}>
          <img ref={originalImage} src={image} alt="업로드한 검사 이미지" onLoad={() => setImageLoaded(true)} onError={() => setOriginalError("원본 이미지를 표시할 수 없어요.")} />
          {inStudio && <canvas ref={overlayCanvas} className="image-overlay-canvas" hidden={!showOverlay} aria-label="수정본 미리보기" />}
          {imageLoaded && findings.map((item,index) => filters[item.severity??"yellow"] && <InspectionMarker key={index}
            markerRef={(element) => { markers.current[index] = element; }} severity={item.severity} x={item.x} y={item.y}
            summary={item.observation} selected={selectedIndex === index} select={() => {
              setSelected(index);
              if (inStudio) { setTab("review");panels.openRight(); }
              else if (window.matchMedia("(max-width:750px)").matches) document.getElementById("active-image-finding")?.scrollIntoView({ block:"nearest" });
            }} />)}
        </div></div> : <div className="panel empty image-placeholder">
          <ImageIcon size={28} />
          <p>{originalError || (!record || record.stored ? "원본 이미지를 불러오는 중…" : "원본 미저장 · 현재 탭에 남아 있는 원본이 없어요.")}</p>
          {originalError && record?.stored && <button className="button secondary" onClick={() => { setOriginalError(""); setImageRequest((value) => value + 1); }}>원본 다시 불러오기</button>}
        </div>}
        {image && originalError && <p className="error" role="alert">{originalError}</p>}
      </section>
      <aside className="evidence image-evidence" aria-label="이미지 검사 결과" data-tab={inStudio?tab:undefined}>
        {inStudio && <><div className="stitch-selected-element"><small>선택한 요소</small><strong>{active?.element ?? record?.name}</strong></div><StudioTabs value={tab} select={setTab} /></>}
        <div className="stitch-panel-review">
        {!record && !loadError && <p role="status">검사 결과 불러오는 중…</p>}
        {loadError && <div role="alert" className="change"><p>{loadError}</p>
          <button className="button secondary" disabled={busy} onClick={() => { setLoadError(""); setRequest((value) => value + 1); }}>결과 다시 확인</button></div>}
        {record?.status === "running" && <div role="status"><h2>이미지 검사 중…</h2><p>화면의 의심 위치와 확인할 사실을 분석하고 있어요.</p></div>}
        {record?.status === "failed" && <div className="image-result-status" role="alert"><h2><TriangleAlert size={19} />검사를 완료하지 못했어요</h2><p>{record.error}</p>
          {record.retry_allowed && (local || record.figma_source ? <button className="button primary" disabled={busy} onClick={() => void again("retry")}>{busy ? "다시 검사 중…" : "다시 시도"}</button>
            : <Link className="button secondary" href={"/projects/" + project + "?scan=image"}>프로젝트에서 이미지 다시 선택</Link>)}
          {!record.retry_allowed && <button className="button secondary" onClick={() => setRequest((value) => value + 1)}>결과 다시 확인</button>}</div>}
        {record?.status === "complete" && <>
          {!record.figma_source && !inStudio && <Link className="button primary" href={projectStudioHref(project,scan,"image",active?selectedIndex:undefined)}>디자인 스튜디오로 이동</Link>}
          {record.figma_source && <><Link className="button primary" href={figmaStudioHref(project,scan,active?selectedIndex:undefined)}>디자인 스튜디오로 이동</Link><p className="muted">Figma 시안 · {record.figma_source.fileName} / {record.figma_source.frameName}. 초기값, 결제, 반복 노출은 실제 서비스에서 확인해 주세요.</p><FigmaFeedback key={selectedIndex} project={project} scan={scan} source={record.figma_source} finding={active} item={selectedIndex}/></>}
          <h2>{findings.length ? `의심 요소 ${findings.length}건` : <><CheckCircle size={19} />발견 0건</>}</h2>
          {!findings.length && <p>이 이미지에서 확인할 근거가 있는 의심 요소를 발견하지 못했어요.</p>}
          <p className="muted">검토 범위 밖 · 제출된 이미지에서 볼 수 없는 화면과 이전 조작, 결제·동의 기록, 거절 후 재노출</p>
          {findings.length > 1 && <div className="image-result-list" role="group" aria-label="결과 카드 선택">
            {findings.map((item,index) => <button className="finding" aria-pressed={index === selectedIndex} key={index} onClick={() => setSelected(index)}>
              <strong><span className="mark">{item.severity==="red"?"!":"?"}</span>{ruleFor(item.typeId)?.title??titles[item.typeId]}</strong></button>)}
          </div>}
          {active && <FindingCard finding={active} index={selectedIndex} title={titles[active.typeId]} project={project} scan={scan} zoom={zoom} inStudio={inStudio} />}
          {inStudio && canEdit && !record.figma_source && imageLoaded && <section className="change image-edit-controls" aria-label="이미지 수정">
            <h3>이미지 수정 레이어</h3>
            <p>선택 영역이나 마커 주변에 새 문구를 덧씌울 수 있어요. 사용 흐름은 다시 검토해 주세요.</p>
            <label>대체 문구 <input value={overlayText} maxLength={90} onChange={(event)=>{setOverlayText(event.target.value);setOverlayPreview(false);}} /></label>
            <div className="tabs">
              <button aria-pressed={showOriginal} onClick={()=>setShowOriginal(true)}>원본</button>
              <button aria-pressed={!showOriginal} onClick={()=>setShowOriginal(false)}>수정본</button>
            </div>
            <div className="upload-actions">
              <button className="button secondary" disabled={!overlayText.trim()} onClick={()=>{setOverlayPreview(true);setShowOriginal(false);}}>개선안 확인하기</button>
              <button className="button primary" disabled={!overlayPreview||overlays.items.length>=50} onClick={()=>{if(overlays.apply(draftOverlay)){setOverlayPreview(false);setOverlayText("");}}}>적용</button>
              <button className="button secondary" disabled={!overlays.canUndo} onClick={()=>{overlays.move(-1);setOverlayPreview(false);}}>실행 취소</button>
              <button className="button secondary" disabled={!overlays.canRedo} onClick={()=>{overlays.move(1);setOverlayPreview(false);}}>다시 실행</button>
              <button className="button secondary" disabled={!overlays.items.length} onClick={downloadImage}>수정 이미지 다운로드</button>
            </div>
            {overlays.status && <p role="status">{overlays.status}</p>}
            {overlayError && <p role="alert">{overlayError}</p>}
          </section>}
          {!record.stored && <p className="muted">검사 결과는 프로젝트에서 다시 열 수 있어요. 원본은 비공개 저장소에 저장되지 않았어요.</p>}
          {!record.stored && status?.storage && local && <button className="button secondary" disabled={busy} onClick={() => void again("save")}>{busy ? "원본 저장 중…" : "원본 저장 다시 시도"}</button>}
        </>}
        </div>
        {inStudio && record?.status==="complete" && <div className="stitch-panel-ai">
          <StudioAI key={selectedIndex} project={project} target={scan} kind="image" frame={record.name} name={active?.element}
            item={active?selectedIndex:undefined} node={active?String(selectedIndex):undefined} current={active?.evidence}
            canEdit={canEdit&&imageLoaded} preview={(text)=>{setOverlayText(text??"");setOverlayPreview(Boolean(text));setShowOriginal(false);}}
            apply={({text})=>{if(text){overlays.apply({...draftOverlay,text});setOverlayPreview(false);setOverlayText("");setTab("review");}}} />
        </div>}
      </aside>
    </main>
  </div>;
}

function FindingCard({ finding, index, title, project, scan, zoom, inStudio }: {
  finding: ImageFinding; index: number; title: string; project: string; scan: string; zoom: number; inStudio?: boolean;
}) {
  const settings = new URLSearchParams({ item: String(index), zoom: String(zoom) });
  const context = new URLSearchParams(settings);
  context.set("from", "image");
  context.set("project", project);
  context.set("work", scan);
  if (inStudio) context.set("studio", "1");
  const rule = ruleFor(finding.typeId);
  return <article className="image-finding" id="active-image-finding">
    <h3><span className="mark">{finding.severity==="red"?"!":"?"}</span>{rule?.title??title}</h3>
    <section><h4>관찰한 사실</h4><p>{finding.observation}</p><p className="muted">{finding.evidence}</p>
      {finding.paidOptionEvidence && <p className="muted">{finding.paidOptionEvidence}</p>}
      {finding.selectionEvidence && <p className="muted">{finding.selectionEvidence}</p>}</section>
    <section><h4>소비자가 헷갈릴 수 있는 이유</h4><p>{finding.reason}</p></section>
    <section><h4>이미지만으로 알 수 없는 사실</h4><p>{finding.verification}</p></section>
    <section className="change"><h4>개선안</h4><p>{finding.improvement}</p></section>
    <EvidenceSearch key={finding.typeId} initial={rule?.title ?? title ?? ""} rule={finding.typeId === "10" ? "cancel_friction" : undefined} />
    {/^\d+$/.test(finding.typeId) ? <Link className="library-link" href={"/library/" + finding.typeId + "?" + context}
      onNavigate={() => rememberReviewLocation(settings, inStudio ? { id: scan, kind: "image" } : undefined)}><BookOpen size={17} />왜 문제인가요?</Link>
      : rule && <a className="library-link" href={rule.url}>{rule.classification} · {rule.locator}</a>}
  </article>;
}




