"use client";

import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";

export function LoginForm({ credentials, google }: { credentials: boolean; google: boolean }) {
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
        redirect: false, redirectTo: "/start",
      });
      if (!result?.ok || result.error) throw new Error();
      window.location.assign("/start");
    } catch {
      setError(signup ? "가입할 수 없어요. 이메일을 확인하거나 잠시 후 다시 시도해 주세요." : "로그인할 수 없어요. 이메일과 비밀번호를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function openGoogle() {
    setBusy(true);
    setError("");
    try { await signIn("google", { redirectTo: "/start" }); }
    catch { setError("Google 로그인을 시작하지 못했어요."); setBusy(false); }
  }

  return <>
    <h1>{signup ? "Lighter 회원가입" : "로그인"}</h1>
    <form onSubmit={submit}>
      <label>이메일<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>비밀번호<input key={String(signup)} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} maxLength={128} placeholder={signup ? "8자 이상 입력해 주세요" : undefined} required /></label>
      <button disabled={busy || !credentials}>{signup ? "가입하고 시작하기" : "Lighter 계정으로 로그인"}</button>
    </form>
    <button disabled={busy || !google} onClick={openGoogle}>Google로 로그인</button>
    <button disabled={busy} onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "기존 계정으로 로그인" : "Lighter 계정 만들기"}</button>
    {!credentials && <p>이메일 인증을 준비하고 있어요.</p>}
    {!google && <p>현재 Google 로그인을 사용할 수 없어요.</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
