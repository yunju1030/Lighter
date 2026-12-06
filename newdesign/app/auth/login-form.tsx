"use client";

import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GoogleSignInButton, loginAvailabilityNote } from "../../components/google-sign-in";
import { signupWelcomeHref, type LoginMethods } from "../../lib/auth-return";
import styles from "./auth.module.css";

export function LoginForm({ methods, next, mode }: {
  methods: LoginMethods; next: string; mode?: "personal" | "team";
}) {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const repository = !mode && next === "/projects";
  const availabilityNote = loginAvailabilityNote(methods);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const destination = signup ? signupWelcomeHref(next) : next;
      const result = await signIn("credentials", {
        email: data.get("email"), password: data.get("password"), mode: signup ? "signup" : "login",
        redirect: false, redirectTo: destination,
      });
      if (!result?.ok || result.error) throw new Error();
      if (mode || signup) window.location.replace(destination);
      else window.location.assign(destination);
    } catch {
      setError(signup ? "가입할 수 없어요. 이메일을 확인하거나 잠시 후 다시 시도해 주세요." : "로그인할 수 없어요. 이메일과 비밀번호를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  return <>
    <div className={styles.heading}>
      <h1>{signup ? "Lighter 회원가입" : mode ? "로그인하고 시작하기" : repository ? "나의 저장소에 로그인" : "로그인"}</h1>
      {repository && <p>로그인하면 내 개인 프로젝트와 참여한 팀의 작업을 이어갈 수 있어요.</p>}
      {mode && <p>{mode === "team" ? "로그인하면 다른 기기에서도 참여한 팀 프로젝트를 다시 열 수 있어요."
        : "로그인하면 다른 기기에서도 내 프로젝트와 검토를 이어갈 수 있어요."}</p>}
    </div>
    <div className={styles.google}>
      <GoogleSignInButton available={methods.google} next={next} replace={!!mode} busy={busy} className={styles.secondary}
        onBusy={setBusy} onError={setError} description={availabilityNote ? "login-availability" : undefined} />
      {availabilityNote && <p className={styles.unavailable} id="login-availability">{availabilityNote}</p>}
    </div>
    <div className={styles.divider}>Lighter 이메일 계정</div>
    {methods.email ? <form className={styles.fields} onSubmit={submit} aria-busy={busy}>
      <label>이메일<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>비밀번호<input key={String(signup)} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} maxLength={128} placeholder={signup ? "8자 이상 입력해 주세요" : undefined} required /></label>
      <button className={styles.primary} disabled={busy}>{signup ? "가입하고 시작하기" : "Lighter 계정으로 로그인"}</button>
    </form> : <button type="button" disabled className={styles.primary} aria-describedby="login-availability">Lighter 계정으로 로그인</button>}
    {error && <p role="alert">{error}</p>}
    {methods.email && <button type="button" className={styles.switchMode} disabled={busy}
      onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "기존 계정으로 로그인" : "Lighter 계정 만들기"}</button>}
    {(mode || repository) && <div className={styles.guest}>
      <Link href={repository ? "/projects?guest=1" : next} replace className={styles.guestLink} aria-disabled={busy || undefined}
        onClick={(event) => { if (busy) event.preventDefault(); }}>{repository ? "게스트 저장소 열기" : "게스트로 시작"} <ArrowRight size={16} aria-hidden="true" /></Link>
      <p>{repository ? "이 브라우저에서 작업한 프로젝트를 볼 수 있어요." : mode === "team" ? "게스트는 이 브라우저에서 참여한 팀을 다시 열 수 있어요." : "게스트의 프로젝트는 이 브라우저에 저장돼요."}</p>
    </div>}
  </>;
}
