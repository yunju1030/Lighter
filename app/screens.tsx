"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, CodeXml, Coffee, Eye, Layers, Folder, FolderOpen, Image as ImageIcon, Plus, Search, TriangleAlert, X } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type WebsiteSummary } from "./website/archive";
import { deleteProjectWorks, deleteWebsiteWork, listWorks } from "./website/storage";
import { StitchHeader, StitchHome, StitchProjectNav, StitchProjectCard, StitchNewCard, StitchProjectForm, StitchWeb, StitchImage, StitchFigma } from "./stitch-templates";
import { WebsiteUpload } from "./website/upload";
import { AccountNavigation, accountCall, Discussion, ImportProjects, InvitePanel, roleName, useAccount, type Role } from "./account";
import { ImageUpload } from "./images/screens";
import { projectStudioHref } from "./editor/routes";
import { figmaStudioHref } from "./figma/studio";
import { FigmaImport } from "./figma/screens";
import { imageHref, type ImageScan } from "./images/types";
import { forgetCachedImage } from "./images/memory";

type LocalProject = { id: string; name: string; description: string; type: "개인" | "팀"; created: string; role?: Role };
export type Preview = "initial" | "before" | "after";
const storageKey = "lighter.projects.v1";
const example = "오후상점 결제 페이지 개선";
const studioUrl = "/projects/example/studio";
const finding = "유료 옵션 사전 선택";
const observation = "고객이 직접 선택하기 전에 3,000원짜리 선물 포장이 선택되어 있어요.";
const improvement = "선물 포장을 해제한 상태로 시작하고, 원하는 고객이 직접 선택하도록 해요.";

function readProjects(): LocalProject[] {
  return JSON.parse(localStorage.getItem(storageKey) ?? "[]");
}

function useProjects() {
  const [projects, setProjects] = useState<LocalProject[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    function refresh() {
      try {
        setProjects(readProjects());
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    }
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  return { projects, status };
}

function useAccountProjects() {
  const local = useProjects();
  const { status } = useAccount();
  const [remote,setRemote] = useState<LocalProject[]>();
  const [error,setError] = useState(false);
  const [request,setRequest] = useState(0);
  const online = Boolean(status?.account);
  useEffect(() => {
    if (!online) return;
    let active = true;
    accountCall<LocalProject[]>("projects").then(
      (items) => { if (active) { setRemote(items); setError(false); } },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [online,request]);
  return { online, accountStatus: status, local: local.projects, projects: online ? remote ?? [] : local.projects,
    status: !status ? "loading" : online ? error ? "error" : remote ? "ready" : "loading" : local.status,
    remove: (id:string) => {
      if (online) setRemote(items=>items?.filter(project=>project.id!==id));
      else window.dispatchEvent(new Event("storage"));
    },
    refresh: () => setRequest((value) => value + 1) };
}

export function Header({ home = false }: { home?: boolean }) {
  return <header className={home ? "top home-top" : "top"}>
    <div className="top-inner">
      <nav aria-label="주 메뉴">
        {home || <Link href="/projects">작업 저장소</Link>}
        <Link href="/library">다크패턴 라이브러리</Link>
      </nav>
      <Link className="brand" href="/" aria-label="Lighter 홈"><i />Lighter</Link>
      <div className="top-actions">{home && <Link className="button secondary" href="/projects">작업 저장소</Link>}<AccountNavigation className="button secondary" /></div>
    </div>
  </header>;
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(event)=>{event.preventDefault();close();}} className="modal">
    <div className="modal-heading"><h2>{title}</h2><button className="icon-button" aria-label="닫기" onClick={close}><X size={20} /></button></div>
    <div className="modal-body">{children}</div>
  </dialog>;
}

export function Home() {
  return <div className="stitch"><StitchHome /></div>;
}

export function Workspace() {
  const { projects, status, online, local, refresh, remove } = useAccountProjects();
  const [query, setQuery] = useState("");
  const [menu,setMenu] = useState<string>();
  const [target,setTarget] = useState<LocalProject>();
  const [busy,setBusy] = useState(false);
  const pending = useRef(false);
  const [failure,setFailure] = useState("");
  const [notice,setNotice] = useState("");
  async function confirmDelete() {
    if (!target || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure("");
    setNotice("");
    const project = target.id;
    try {
      if (online) {
        const result = await accountCall<{pendingFiles:number}>("project:delete",{project});
        if (result.pendingFiles) setNotice("프로젝트는 삭제됐지만 일부 저장 파일을 정리하지 못했어요.");
      } else {
        await deleteProjectWorks(project);
        localStorage.setItem(storageKey,JSON.stringify(readProjects().filter(item=>item.id!==project)));
      }
      try {
        for (const key of Object.keys(localStorage)) {
          if (key==="lighter.board:"+project || key==="lighter.last-screen:"+project ||
              ["lighter.design.v1:","lighter.last-layer:","lighter.image-overlays:"].some(prefix=>key.startsWith(prefix+project+":"))) localStorage.removeItem(key);
        }
      } catch { /* The project record has already been removed. */ }
      remove(project);
      setTarget(undefined);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "프로젝트를 삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const deleteTitle = target ? "‘"+target.name+"’을 삭제할까요?" : "";
  const matches = projects.filter((project) => (project.name + " " + project.description).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="stitch"><StitchHeader /><main className="max-w-[1280px] mx-auto px-4 md:px-8 py-10">
    <StitchProjectNav current="list" repo={projects[0] ? "/projects/"+projects[0].id : undefined} />
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md"><div><h1 className="font-headline text-headline-lg mb-1">내 프로젝트</h1><p className="text-body-md text-light-on-surface-variant">최근에 점검하던 프로젝트로 바로 돌아가거나 새 프로젝트를 시작하세요.</p></div>
        <label className="search"><Search size={18} /><input value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="프로젝트 검색" aria-label="프로젝트 검색" /></label>
      </div>
      {status === "loading" && <p role="status">프로젝트 불러오는 중…</p>}
      {status === "error" && <p role="alert">프로젝트를 읽을 수 없어요. <button className="button secondary" onClick={refresh}>다시 시도</button></p>}
      {status === "ready" && query.trim() && matches.length===0 && <p role="status">검색 결과가 없어요.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
        {matches.map((project)=><StitchProjectCard key={project.id} name={project.name} type={project.type} description={project.description} detail={new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul"}).format(new Date(project.created))} href={"/projects/"+project.id} studio={projectStudioHref(project.id)}
          menu={(!online || project.role==="owner") && <div className="stitch-project-menu" onKeyDown={(event)=>{if(event.key==="Escape"){event.stopPropagation();setMenu(undefined);}}}>
            <button className="icon-button" type="button" aria-label={project.name+" 프로젝트 메뉴"} aria-expanded={menu===project.id} onClick={()=>setMenu(menu===project.id?undefined:project.id)}>⋯</button>
            {menu===project.id && <button className="stitch-delete-menu-item" type="button" onClick={()=>{setMenu(undefined);setFailure("");setTarget(project);}}>프로젝트 삭제</button>}
          </div>} />)}
        {!query.trim() && <StitchNewCard />}
      </div>
    </section>
    {!query.trim() && <section className="mt-8"><Link className="text-label-lg text-light-primary hover:underline" href="/projects/example">예시 프로젝트 열기</Link></section>}
    {online && <ImportProjects projects={local} refresh={refresh} />}
    {notice && <p role="status">{notice}</p>}
    {target && <Modal title={deleteTitle} close={()=>{if(!pending.current)setTarget(undefined);}}>
      {failure && <p className="error" role="alert">{failure}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={()=>setTarget(undefined)}>취소</button>
        <button type="button" className="button primary stitch-delete-button" disabled={busy} onClick={()=>void confirmDelete()}>{busy?"삭제 중…":"삭제하기"}</button>
      </div>
    </Modal>}
  </main></div>;
}

export function NewProject() {
  const router = useRouter();
  const [error, setError] = useState("");
  const { status } = useAccount();
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(false);
  const key = useRef("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status || status.unavailable || busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    if (!name) { setError("프로젝트 이름을 입력해 주세요."); return; }
    key.current ||= crypto.randomUUID();
    const project = { id: key.current, name, description: String(form.get("description")).trim(), type: "개인" as const, created: new Date().toISOString() };
    setBusy(true); setError("");
    try {
      const target = status.account ? await accountCall<{ id:string }>("create",{ ...project,key:project.id }) : project;
      if (!status.account) localStorage.setItem(storageKey, JSON.stringify([project, ...readProjects().filter((item) => item.id !== project.id)]));
      setSaved(true);
      router.push("/projects/" + target.id + "?saved=1");
    } catch (problem) {
      setError(status.account && problem instanceof Error ? problem.message : "프로젝트를 저장할 수 없어요.");
      setBusy(false);
    }
  }
  return <div className="stitch"><StitchHeader /><main className="max-w-[1280px] mx-auto px-4 md:px-8 py-10">
    <StitchProjectNav current="new" />
    <StitchProjectForm submit={submit} disabled={!status || status.unavailable || busy}
      label={saved ? "저장 완료" : busy ? "저장 중…" : error ? "저장 다시 시도" : "프로젝트 만들기"}
      messages={<>{error && <p className="error" role="alert">{error}</p>}{status?.unavailable && <p role="alert">계정 저장 상태를 확인하지 못했어요.</p>}</>} />
  </main></div>;
}

const scanActions = [
  { kind: "website", label: "웹사이트 파일 검사", description: "HTML 또는 정적 ZIP에서 유료 옵션의 초기 선택을 검토해요.", icon: CodeXml },
  { kind: "image", label: "이미지 검사", description: "스크린샷에서 의심 위치와 확인할 사실을 살펴봐요.", icon: ImageIcon },
  { kind: "figma", label: "Figma에서 불러오기", description: "Figma 파일에서 검토할 프레임을 불러와요.", icon: Layers },
] as const;
type InspectionTarget = { id:string; name:string; kind:"image"|"website" };

export function Project({ id, scanImage = false, scanFigma = false, scanWebsite = false, saved = false }: { id: string; scanImage?: boolean; scanFigma?: boolean; scanWebsite?:boolean; saved?: boolean }) {
  const { projects, status, online, accountStatus } = useAccountProjects();
  const [action, setAction] = useState<(typeof scanActions)[number] | undefined>(scanImage ? scanActions[1] : scanFigma ? scanActions[2] : scanWebsite ? scanActions[0] : scanActions[0]);
  const [works, setWorks] = useState<WebsiteSummary[]>();
  const [worksError, setWorksError] = useState(false);
  const [images,setImages] = useState<Pick<ImageScan,"id"|"name"|"stored"|"status"|"figma_source">[]>();
  const [imageError,setImageError] = useState(false);
  const [reloadWorks,setReloadWorks] = useState(0);
  const [openMenu,setOpenMenu] = useState<string>();
  const [deleting,setDeleting] = useState<InspectionTarget>();
  const [deleteBusy,setDeleteBusy] = useState(false);
  const [deleteError,setDeleteError] = useState("");
  const [deleteNotice,setDeleteNotice] = useState("");
  const deletePending = useRef(false);
  const demo = id === "example";
  const project = projects.find((item) => item.id === id);
  const canEdit = project?.role !== "viewer";
  function inspectionMenu(item: InspectionTarget) {
    if (!canEdit) return null;
    const key=item.kind+":"+item.id;
    return <div className="stitch-inspection-menu" onKeyDown={(event)=>{if(event.key==="Escape"){event.stopPropagation();setOpenMenu(undefined);}}}>
      <button type="button" className="icon-button" aria-label={item.name+" 검사 메뉴"} aria-expanded={openMenu===key}
        onClick={()=>setOpenMenu(openMenu===key?undefined:key)}>⋯</button>
      {openMenu===key && <button type="button" className="stitch-delete-menu-item" onClick={()=>{setOpenMenu(undefined);setDeleteError("");setDeleting(item);}}>검사 삭제</button>}
    </div>;
  }
  async function confirmInspectionDelete() {
    if (!deleting || deletePending.current) return;
    deletePending.current = true;
    setDeleteBusy(true);
    setDeleteError("");
    setDeleteNotice("");
    const item = deleting;
    try {
      if (online) {
        const result=await accountCall<{pendingFiles:number}>("inspection:delete",{project:id,target:item.id,kind:item.kind});
        if(result.pendingFiles) setDeleteNotice("검사 기록은 삭제됐지만 일부 저장 파일을 정리하지 못했어요.");
      } else {
        await deleteWebsiteWork(id,item.id);
      }
      if(item.kind==="image") {
        forgetCachedImage(id,item.id);
        setImages(items=>items?.filter(image=>image.id!==item.id));
      } else setWorks(items=>items?.filter(work=>work.id!==item.id));
      try {
        for(const prefix of ["lighter.design.v1:","lighter.last-layer:","lighter.image-overlays:"]) localStorage.removeItem(prefix+id+":"+item.id);
        if(localStorage.getItem("lighter.last-screen:"+id)===item.id) localStorage.removeItem("lighter.last-screen:"+id);
      } catch { /* The inspection has already been removed. */ }
      setDeleting(undefined);
    } catch(error) {
      setDeleteError(error instanceof Error ? error.message : "검사를 삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      deletePending.current = false;
      setDeleteBusy(false);
    }
  }
  useEffect(() => {
    if (demo || !project) return;
    let active = true;
    (online ? accountCall<WebsiteSummary[]>("works",{ project:id }) : listWorks(id)).then((records) => { if (active) { setWorks(records); setWorksError(false); } }, () => { if (active) setWorksError(true); });
    return () => { active = false; };
  }, [demo, id, online, project, reloadWorks]);
  useEffect(() => {
    if (!online || !project) return;
    let active = true;
    setImageError(false);
    accountCall<Pick<ImageScan,"id"|"name"|"stored"|"status"|"figma_source">[]>("image:list",{ project:id }).then(
      (items) => { if (active) setImages(items); },
      () => { if (active) setImageError(true); },
    );
    return () => { active = false; };
  },[online,project,id,reloadWorks]);
  return <div className="stitch"><StitchHeader /><main className="max-w-[1280px] mx-auto px-4 md:px-8 py-10">
    <StitchProjectNav current="repo" repo={"/projects/"+id} />
    {demo || project ? <>
      <div className="flex flex-wrap justify-between items-end gap-gutter-md mb-6"><div>
        <div className="flex items-center gap-gutter-sm mb-1"><Link href="/projects" className="text-label-md text-light-on-surface-variant hover:text-light-primary">내 프로젝트</Link><span aria-hidden="true">›</span><span className="text-headline-md">{demo ? example : project?.name}</span></div>
        <h1 className="text-headline-lg">어떤 디자인을 분석할까요?</h1>
        {project?.description && <p className="text-body-md text-light-on-surface-variant">{project.description}</p>}
      </div><Link className="button primary" href={demo ? studioUrl : projectStudioHref(id)}>디자인 스튜디오로 이동</Link></div>
      {saved && <p role="status">프로젝트 저장 완료</p>}
      {project?.role && <p className="muted">내 권한 · {roleName[project.role]}</p>}
      {canEdit && <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
        {!demo && <StitchWeb selected={action?.kind==="website"} select={()=>setAction(scanActions[0])} />}
        <StitchImage selected={action?.kind==="image"} select={()=>setAction(scanActions[1])} />
        <StitchFigma selected={action?.kind==="figma"} select={()=>setAction(scanActions[2])} />
      </div>}
      {action && canEdit && <section className="my-6 bg-light-surface border border-light-outline-variant rounded-lg p-5 md:p-8" aria-label={action.label}>
        <h2 className="text-headline-md mb-3">{action.label}</h2>
        {action.kind === "website" && !demo ? <WebsiteUpload projectId={id} online={online} storageReady={Boolean(accountStatus?.storage)} onImage={()=>setAction(scanActions[1])} /> :
          action.kind === "image" ? online && !demo ? <ImageUpload project={id} /> : <ImageReview /> :
          action.kind === "figma" ? online && !demo ? <FigmaImport project={id} /> : <Link className="button primary" href="/auth">로그인 후 Figma 연결</Link> : <p>샘플을 스튜디오에서 열거나 새 프로젝트에 원본을 올려보세요.</p>}
      </section>}
      <section><h2 className="section-title">최근 작업</h2>{demo ?
        <div className="panel work-row"><CodeXml size={20} /><div><strong className="mono">checkout.html</strong><p>웹사이트 파일 · 예시 발견 항목 1개</p></div><Link className="button primary" href={studioUrl}>디자인 스튜디오 열기</Link></div> :
        worksError ? <p role="alert">검사 작업을 읽을 수 없어요. <button className="button secondary" onClick={() => setReloadWorks((value) => value + 1)}>다시 시도</button></p> :
        !works ? <p role="status">검사 작업 불러오는 중…</p> :
        works.length ? <div className="work-list">{works.map((work) => <div className="panel work-row" key={work.id}>
          <CodeXml size={20} /><div><strong className="mono">{work.name}</strong><p>{work.entry}</p></div>
          <Link className="button secondary" href={projectStudioHref(id,work.id,"html")}>디자인 스튜디오로 이동</Link>
          {inspectionMenu({id:work.id,name:work.name,kind:"website"})}
        </div>)}</div> :
        <div className="empty panel"><FolderOpen size={30} /><h2>아직 웹사이트 검사 작업이 없어요</h2><p>웹사이트 파일을 올리면 검사 작업이 이곳에 표시됩니다.</p></div>}</section>
      {online && project && <section><h2 className="section-title">이미지 검사 결과</h2>
        {imageError ? <p role="alert">이미지 검사를 불러오지 못했어요. <button className="button secondary" onClick={() => setReloadWorks((value) => value + 1)}>다시 시도</button></p>
          : !images ? <p role="status">이미지 검사 결과 불러오는 중…</p>
          : images.length ? <div className="work-list">{images.map((image) => <div className="panel work-row" key={image.id}>
            <ImageIcon size={20} /><div><strong className="mono">{image.figma_source ? image.figma_source.frameName + " · Figma" : image.name}</strong><p>{image.status === "running" ? "검사 중" : image.status === "failed" ? "검사 실패" : image.stored ? "원본 저장됨" : "원본 미저장"}</p></div>
            <Link className="button secondary" href={imageHref(id,image.id)}>검사 결과 열기</Link>{image.status==="complete"&&<Link className="button primary" href={image.figma_source?figmaStudioHref(id,image.id):projectStudioHref(id,image.id,"image")}>디자인 스튜디오로 이동</Link>}
            {inspectionMenu({id:image.id,name:image.figma_source?.frameName??image.name,kind:"image"})}
          </div>)}</div> : <p className="muted">아직 이미지 검사 결과가 없어요.</p>}
      </section>}
      {demo && <p className="demo-download"><a href="/samples/afternoon-shop.zip" className="button secondary" download>오후상점 샘플 ZIP 다운로드</a></p>}
      {online && project?.type === "팀" && <div className="team-panels">
        {project.role === "owner" && <InvitePanel project={id} />}
        <Discussion project={id} canEdit={canEdit} />
      </div>}
    </> : <div className="empty panel"><p role="status">{status === "loading" ? "프로젝트 불러오는 중…" : status === "error" ? "브라우저 저장소에 접근할 수 없어요." : "이 브라우저에서 프로젝트를 찾을 수 없어요."}</p></div>}
    {deleteNotice && <p role="status">{deleteNotice}</p>}
    {deleting && <Modal title={"‘"+deleting.name+"’ 검사를 삭제할까요?"} close={()=>{if(!deletePending.current)setDeleting(undefined);}}>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" disabled={deleteBusy} onClick={()=>setDeleting(undefined)}>취소</button>
        <button type="button" className="button primary stitch-delete-button" disabled={deleteBusy} onClick={()=>void confirmInspectionDelete()}>{deleteBusy?"삭제 중…":"삭제하기"}</button>
      </div>
    </Modal>}
  </main></div>;
}

function ImageReview() {
  const [image, setImage] = useState<File>();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!image) return;
    const objectUrl = URL.createObjectURL(image);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);
  return <div className="upload-form">
    <p>실제 구매 화면의 스크린샷을 열고 라이브러리의 확인 기준과 대조해 보세요. 자동 검사는 로그인한 계정 프로젝트에서 할 수 있어요.</p>
    <label htmlFor="review-image">검토할 이미지</label>
    <input id="review-image" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" onChange={(event) => {
      const file = event.target.files?.[0];
      setImage(undefined); setUrl(""); setError("");
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|avif|gif)$/.test(file.type) || file.size > 20 * 1024 * 1024) setError("20MB 이하의 PNG, JPEG, WebP, AVIF 또는 GIF를 선택해 주세요.");
      else setImage(file);
    }} />
    {image && url && !error && <img className="manual-image" src={url} alt="검토할 업로드 이미지" onError={() => setError("이미지를 표시할 수 없어요.")} />}
    {error && <p className="error" role="alert">{error}</p>}
    <Link className="library-link" href="/library/3"><BookOpen size={17} />라이브러리 확인 기준 보기</Link>
  </div>;
}

export function Studio({ initial, gift }: { initial: Preview; gift: boolean }) {
  const [mode, setMode] = useState(initial);
  const [wrapped, setWrapped] = useState(gift);
  const option = useRef<HTMLInputElement>(null);
  const improved = mode === "after";
  const selected = improved ? wrapped : true;
  const total = (28000 + (selected ? 3000 : 0)).toLocaleString("ko-KR") + "원";
  const detail = "/library/3?from=studio&preview=" + mode + "&gift=" + (wrapped ? "1" : "0");

  function preview() {
    setWrapped(false);
    setMode("after");
  }

  return <>
    <header className="studio-top"><div><Link href="/projects/example">프로젝트로 돌아가기</Link><span className="muted">|</span><span className="mono">checkout.html</span></div><span className="badge">예시 프로젝트</span></header>
    <main className="studio">
      <aside className="findings"><div className="section-head"><h2>발견 항목</h2><span className="badge warning">1개</span></div>
        <button className="finding" onClick={() => { option.current?.focus(); option.current?.scrollIntoView({ block: "nearest" }); }}><strong><Mark />{finding}</strong><small>선물 포장 추가 (+3,000원)</small></button>
      </aside>
      <section className="canvas" aria-label="오후상점 결제 미리보기">
        {mode !== "initial" && <div className="preview-controls"><span><Eye size={17} /> 변경 미리보기</span><div className="tabs" role="group" aria-label="미리보기 비교">
          <button aria-pressed={!improved} onClick={() => setMode("before")}>원본</button><button aria-pressed={improved} onClick={() => setMode("after")}>수정 예정</button>
        </div></div>}
        <article className="shop"><div className="shop-head"><h2>오후상점</h2><small>장바구니 › 주문/결제</small></div>
          <div className="shop-body"><h2>주문 상품</h2>
            <div className="product">
              <span className="mug-placeholder" aria-hidden="true"><Coffee size={34} /></span>
              <div><strong>오후 머그</strong><small>수량 1개 · 무료 배송</small></div><strong>28,000원</strong>
            </div>
            <div><strong>추가 옵션</strong><label className={"gift" + (improved ? "" : " flagged")}><input ref={option} type="checkbox" checked={selected} aria-disabled={!improved} onChange={(event) => { if (improved) setWrapped(event.target.checked); }} /> 선물 포장 추가 (+3,000원){!improved && <Mark />}</label></div>
            <div className="totals"><div><span>상품 금액</span><span>28,000원</span></div><div><span>배송비</span><span>무료 배송</span></div><div><span>선물 포장</span><span>{selected ? "+3,000원" : "0원"}</span></div>
              <div className="total"><strong>결제 예정 금액</strong><output aria-live="polite">{total}</output></div></div>
            <button className="shop-pay" disabled>{total} 결제하기</button>
          </div>
        </article>
      </section>
      <aside className="evidence" aria-label="발견 근거와 개선안">
        <h2><Mark />{finding}</h2>
        <section><h3>발견한 내용</h3><p>{observation}</p></section>
        <section><h3>개선안</h3><p>{improvement}</p></section>
        <section className="change"><h3>변경 범위</h3><p>선물 포장 옵션의 기본 선택 상태</p></section>
        {mode === "initial" ? <button className="button primary" onClick={preview}>변경 미리보기</button> : <button className="button secondary" onClick={() => setMode("initial")}>검토 화면으로 돌아가기</button>}
        <Link className="library-link" href={detail}><BookOpen size={18} /> 관련 유형 보기</Link>
      </aside>
    </main>
  </>;
}

function Mark() {
  return <span className="mark" aria-label="의심 요소"><TriangleAlert size={14} /></span>;
}





