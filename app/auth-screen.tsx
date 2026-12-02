"use client";

import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";
import { AccountControls, useAccount } from "./account";
import { StitchAuth } from "./stitch-templates";

export function AuthScreen({ redirectTo }: { redirectTo:string }) {
  const { status } = useAccount();
  const [mode,setMode] = useState<"initial"|"login"|"signup">("initial");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function authenticate(provider: "google"|"credentials", data?: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (provider === "google") {
        await signIn("google",{ redirectTo });
        return;
      }
      const result = await signIn("credentials",{
        email:String(data?.get("email") ?? ""), password:String(data?.get("password") ?? ""),
        mode, redirect:false, redirectTo,
      });
      if (!result?.ok || result.error) throw new Error();
      window.location.assign(redirectTo);
    } catch {
      setError(mode === "signup" ? "가입할 수 없어요. 다른 이메일을 사용하거나 잠시 후 다시 시도해 주세요." : "로그인할 수 없어요. 입력을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status?.password) void authenticate("credentials",new FormData(event.currentTarget));
  }
  return <div className="stitch bg-light-surface-container-low"><StitchAuth
    mode={mode} setMode={(value)=>{setError("");setMode(value);}}
    login={()=>void authenticate("google")} submit={submit}
    disabled={busy||!status?.password} googleDisabled={busy||!status?.google||!status.database}
    messages={<>
      {status?.account && <AccountControls />}
      {busy && <p role="status" className="text-body-sm">계정 연결 중…</p>}
      {mode!=="initial" && status && !status.password && <p role="status" className="text-body-sm">이메일 계정 저장소 연결이 필요해요.</p>}
      {error && <p role="alert" className="text-body-sm text-alert-red">{error}</p>}
    </>}
  /></div>;
}
