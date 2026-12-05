"use client";

import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";
import styles from "./auth.module.css";

export function LoginForm({ credentials, google, next }: { credentials: boolean; google: boolean; next: string }) {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await signIn("credentials", {
        email: data.get("email"), password: data.get("password"), mode: signup ? "signup" : "login",
        redirect: false, redirectTo: next,
      });
      if (!result?.ok || result.error) throw new Error();
      window.location.assign(next);
    } catch {
      setError(signup ? "가입할 수 없어요. 이메일을 확인하거나 잠시 후 다시 시도해 주세요." : "로그인할 수 없어요. 이메일과 비밀번호를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function openGoogle() {
    setBusy(true);
    setError("");
    try { await signIn("google", { redirectTo: next }); }
    catch { setError("Google 로그인을 시작하지 못했어요."); setBusy(false); }
  }

  return <>
    <h1>{signup ? "Lighter 회원가입" : "로그인"}</h1>
    <form onSubmit={submit}>
      <label>이메일<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>비밀번호<input key={String(signup)} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} maxLength={128} placeholder={signup ? "8자 이상 입력해 주세요" : undefined} required /></label>
      <button disabled={busy || !credentials}>{signup ? "가입하고 시작하기" : "Lighter 계정으로 로그인"}</button>
    </form>
    <button className={styles.google} type="button" disabled={busy || !google} onClick={openGoogle}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
        <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
      </svg>
      <span>Google로 로그인</span>
    </button>
    <button disabled={busy} onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "기존 계정으로 로그인" : "Lighter 계정 만들기"}</button>
    {!credentials && <p>이메일 인증을 준비하고 있어요.</p>}
    {!google && <p>현재 Google 로그인을 사용할 수 없어요.</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
