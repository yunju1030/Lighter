import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, UserRound, UsersRound, Zap } from "lucide-react";
import { auth, authConfigured, googleConfigured, signOut, validAccountId } from "../../server/auth";
import { LoginForm } from "./login-form";
import { authReturn } from "../../lib/auth-return";
import entry from "../../components/entry/entry.module.css";
import styles from "./auth.module.css";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; error?: string }> }) {
  const query = await searchParams;
  const mode = query.mode === "personal" || query.mode === "team" ? query.mode : undefined;
  const next = mode === "team" ? "/teams" : mode === "personal" ? "/personal" : authReturn(query.next);
  const session = authConfigured() ? await auth() : null;
  const signedIn = validAccountId(session?.user?.id);
  if (mode && signedIn) redirect(next);
  const credentials = Boolean(process.env.AUTH_SECRET && process.env.DATABASE_URL);
  return <div className={entry.surface}>
    <header className={entry.header}>
      <Link href="/" prefetch={false} className={entry.brand}><span><Zap size={17} fill="currentColor" aria-hidden="true" /></span>Lighter</Link>
    </header>
    <main className={styles.shell}>
    <section className={styles.card}>
      {mode && <div className={styles.context}>
        <Link href="/start" replace><ArrowLeft size={15} aria-hidden="true" /> 시작 방식 선택</Link>
        <span>{mode === "team" ? <UsersRound size={15} aria-hidden="true" /> : <UserRound size={15} aria-hidden="true" />}
          {mode === "team" ? "팀 프로젝트" : "개인 프로젝트"}</span>
      </div>}
      {signedIn && session?.user ? <>
        <h1>내 계정</h1>
        <p>{session.user.email ?? session.user.name}</p>
        <Link className={styles.primary} href={next}>프로젝트 열기</Link>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
          <button className={styles.secondary}>로그아웃</button>
        </form>
      </> : <>
        {query.error && <p role="alert">인증을 완료하지 못했어요. 다시 로그인해 주세요.</p>}
        <LoginForm credentials={credentials} google={credentials && googleConfigured()} next={next} mode={mode} />
      </>}
    </section>
    </main>
  </div>;
}
