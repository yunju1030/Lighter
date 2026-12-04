"use client";

import Link from "next/link";
import { signIn, signOut } from "next-auth/react";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { openSite, writeZip, type WebsiteWork, type AppliedChanges } from "./website/archive";
import { listWorks, loadWork } from "./website/storage";

type Status = { google: boolean; password?: boolean; database: boolean; storage: boolean; imageAnalysis: boolean; account: { name: string; email:string|null } | null; unavailable?: boolean };
export type Role = "owner" | "editor" | "viewer";
export const roleName: Record<Role, string> = { owner: "소유자", editor: "편집", viewer: "보기" };
const AccountContext = createContext<{ status?: Status; refresh: () => void }>({ refresh() {} });
export function AccountProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>();
  function refresh() {
    fetch("/api/account", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(setStatus).catch(() => setStatus((old) => ({ ...(old ?? { account: null, google: false, database: false, storage: false, imageAnalysis: false }), unavailable: true })));
  }
  useEffect(refresh, []);
  return <AccountContext.Provider value={{ status, refresh }}>{children}</AccountContext.Provider>;
}
export const useAccount = () => useContext(AccountContext);
export function AccountNavigation({className}: {className:string}) {
  const {status,refresh} = useAccount();
  if (!status) return <span className={className} aria-busy="true" aria-label="계정 확인 중">&nbsp;</span>;
  if (status.unavailable) return <button className={className} type="button" onClick={refresh}>계정 상태 다시 확인</button>;
  return <Link className={className+" stitch-account-link"} href="/auth">
    {status.account ? status.account.email ? status.account.email+"님, 반가워요!" : "내 계정" : "로그인 / 회원가입"}
  </Link>;
}
export class AccountError extends Error {
  constructor(message: string, readonly status: number, readonly retryAt?:number) { super(message); }
}
async function request(action: string, data: Record<string, unknown> | FormData = {}) {
  const form = data instanceof FormData;
  if (form) data.set("action", action);
  const response = await fetch("/api/account", {
    method: "POST", headers: form ? undefined : { "Content-Type": "application/json" },
    body: form ? data : JSON.stringify({ ...data, action }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new AccountError(result.error || "연결을 확인하고 다시 시도해 주세요.", response.status, typeof result.retryAt==="number"&&Number.isFinite(result.retryAt)?result.retryAt:undefined);
  }
  return response;
}
export async function accountCall<T>(action: string, data?: Record<string, unknown> | FormData): Promise<T> {
  return (await request(action, data)).json();
}
export async function accountBlob(action: string, data: Record<string,unknown>) {
  return (await request(action, data)).blob();
}
export async function cloudDownload(project: string, file: string, original: boolean) {
  return accountBlob("download", { project,file,original });
}
export async function cloudWork(project: string, file: string) {
  const meta = await accountCall<Omit<WebsiteWork,"files"|"pages"> & { role: Role; revision: number }>("work", { project,file });
  const blob = await cloudDownload(project,file,true);
  return { ...(await openSite(new File([blob], meta.name))), ...meta };
}
export async function cloudUpload(project: string, key: string, file: File, entry: string, changes?: AppliedChanges) {
  const form = new FormData();
  for (const [name,value] of Object.entries({ project,key,entry,name:file.name,file })) form.set(name,value);
  if (changes) form.set("importChanges",JSON.stringify(changes));
  return accountCall<{ id: string }>("upload", form);
}

export function AccountControls() {
  const { status, refresh } = useAccount();
  const [error,setError] = useState("");
  return <div className="account-controls">
    <p>{!status ? "계정 설정 확인 중…" : status.unavailable ? "서버에서 계정 설정을 확인할 수 없어요." : `Google ${status.google ? "설정됨" : "설정 필요"} · Neon ${status.database ? "연결됨" : "연결 또는 마이그레이션 필요"} · 파일 저장소 ${status.storage ? "키 설정됨" : "설정 필요"}`}</p>
    {status?.account ? <><p>{status.account.name}</p><button className="button secondary" onClick={() => void signOut({ redirectTo: "/" })}>로그아웃</button></>
      : <button className="button primary" disabled={!status?.google || !status.database} onClick={() => { setError(""); void signIn("google", { redirectTo: "/projects" }).catch(() => setError("Google 로그인을 시작할 수 없어요.")); }}>Google로 로그인</button>}
    <button className="button secondary" onClick={refresh}>연결 상태 다시 확인</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

type Local = { id: string; name: string; description: string; type: "개인"|"팀" };
export function ImportProjects({ projects, refresh }: { projects: Local[]; refresh: () => void }) {
  const { status } = useAccount();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  if (!projects.length || !status?.account) return null;
  async function run() {
    setBusy(true); setFailed(false); setMessage("계정에 저장 중…");
    try {
      for (const project of projects) {
        const works = await listWorks(project.id);
        if (works.length && !status?.storage) throw new Error("로컬 파일을 가져오려면 비공개 파일 저장소를 설정해 주세요.");
        const target = await accountCall<{ id: string }>("create", { ...project,key:project.id });
        for (const summary of works) {
          const work = await loadWork(project.id,summary.id);
          if (!work) continue;
          const isZip = /\.zip$/i.test(work.name);
          const payload = isZip ? writeZip(work.files) : work.files.find((file) => file.path === work.entry)?.bytes;
          if (!payload) throw new Error("로컬 원본 파일을 찾을 수 없어요.");
          await cloudUpload(target.id,work.id,new File([payload instanceof Blob ? payload : new Uint8Array(payload)],work.name),work.entry,work.applied);
        }
      }
      setMessage("계정에 저장했어요."); refresh();
    } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : "가져오기를 완료하지 못했어요."); refresh(); }
    finally { setBusy(false); }
  }
  return <section className="panel account-panel"><h2>이 브라우저의 로컬 프로젝트</h2>
    <button className="button secondary" disabled={busy} onClick={() => void run()}>{failed ? "가져오기 다시 시도" : `${projects.length}개 프로젝트 가져오기`}</button>
    {message && <p role={failed ? "alert" : "status"}>{message}</p>}</section>;
}

export function InvitePanel({ project }: { project: string }) {
  const [role,setRole] = useState<"editor"|"viewer">("viewer");
  const [link,setLink] = useState("");
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  type TeamMember = { id:string; name:string; role:"editor"|"viewer" };
  const [members,setMembers] = useState<TeamMember[]>([]);
  const [refreshMembers,setRefreshMembers] = useState(0);
  useEffect(() => {
    let active = true;
    accountCall<TeamMember[]>("members",{ project }).then((result) => { if (active) setMembers(result); },() => { if (active) setStatus("팀원 목록을 불러오지 못했어요."); });
    return () => { active = false; };
  },[project,refreshMembers]);
  async function setMemberRole(member:string, role:string) {
    setBusy(true); setStatus("");
    try { setMembers(await accountCall<TeamMember[]>("role",{ project,member,role })); }
    catch (error) { setStatus((error as Error).message); } finally { setBusy(false); }
  }
  async function create() {
    setBusy(true); setStatus(""); setLink("");
    try { const { path } = await accountCall<{ path:string }>("invite",{ project,role }); setLink(location.origin + path); }
    catch (error) { setStatus((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="panel account-panel"><h2>팀원 초대</h2><p>링크는 7일간 유효하며 한 계정에서 사용할 수 있어요.</p>
    <label>초대 권한 <select value={role} onChange={(event) => setRole(event.target.value === "editor" ? "editor" : "viewer")}><option value="viewer">보기</option><option value="editor">편집</option></select></label>
    <button className="button secondary" disabled={busy} onClick={() => void create()}>초대 링크 만들기</button>
    {link && <label>초대 링크<input readOnly value={link} onFocus={(event) => event.target.select()} /></label>}
    <button className="button secondary" disabled={busy} onClick={() => { setStatus(""); setRefreshMembers((value) => value + 1); }}>팀원 목록 새로고침</button>
    {members.map((member) => <label key={member.id}>{member.name} 권한
      <select value={member.role} disabled={busy} onChange={(event) => void setMemberRole(member.id,event.target.value)}><option value="viewer">보기</option><option value="editor">편집</option></select>
    </label>)}
    {status && <p role="alert">{status}</p>}
  </section>;
}

export function AcceptInvite({ token }: { token: string }) {
  const { status } = useAccount();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function accept() {
    setBusy(true); setError("");
    try { const { id } = await accountCall<{ id:string }>("accept",{ token }); location.assign("/projects/" + id); }
    catch (error) { setError((error as Error).message); setBusy(false); }
  }
  return <main className="form-wrap"><section className="panel account-panel"><h1>팀 프로젝트 초대</h1>
    {status?.account ? <button className="button primary" disabled={busy} onClick={() => void accept()}>초대 수락</button>
      : <button className="button primary" disabled={!status?.google || !status.database} onClick={() => void signIn("google",{ redirectTo:"/invite/" + token })}>Google로 로그인</button>}
    {error && <p role="alert">{error}</p>}<Link href="/projects">작업 저장소</Link></section></main>;
}

type Message = { id:string; author:string; body:string; created:string };
export function Discussion({ project, file, page, finding, canEdit }: { project: string; file?: string; page?: string; finding?: string; canEdit: boolean }) {
  const [messages,setMessages] = useState<Message[]>([]);
  const [body,setBody] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const key = useRef("");
  const version = useRef(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const turn = ++version.current;
      try {
        const result = await accountCall<Message[]>("messages",{ project,file,page,finding });
        if (active && turn === version.current) setMessages(result);
      } catch { if (active && turn === version.current) setError("대화를 불러오지 못했어요. 잠시 후 다시 시도합니다."); }
    }
    void load();
    const timer = window.setInterval(load,5000);
    return () => { active = false; window.clearInterval(timer); };
  },[project,file,page,finding]);
  async function send(event:FormEvent) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    setError(""); setBusy(true);
    key.current ||= crypto.randomUUID();
    ++version.current;
    try {
      const result = await accountCall<Message[]>("message",{ project,file,page,finding,body,key:key.current });
      ++version.current; setMessages(result); setBody(""); key.current = "";
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  const title = finding?.startsWith("element:") ? "요소 댓글" : finding ? "항목별 댓글" : file ? "화면 댓글" : "프로젝트 대화";
  return <section className="panel account-panel discussion"><h2>{title}</h2>
    <div className="message-list" aria-live="polite">{messages.map((message) => <article key={message.id}><strong>{message.author}</strong><p>{message.body}</p></article>)}{!messages.length && <p>아직 작성된 메시지가 없어요.</p>}</div>
    {canEdit && <form onSubmit={send}><textarea aria-label={title} value={body} disabled={busy} onChange={(event) => { setBody(event.target.value); key.current=""; }} maxLength={2000} required /><button className="button secondary" disabled={busy}>{busy ? "저장 중…" : error ? "다시 보내기" : "보내기"}</button></form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}


