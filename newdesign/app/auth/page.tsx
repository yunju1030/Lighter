import Link from "next/link";
import { auth, authConfigured, googleConfigured, signOut } from "../../server/auth";
import { LoginForm } from "./login-form";
import styles from "./auth.module.css";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = authConfigured() ? await auth() : null;
  const credentials = Boolean(process.env.AUTH_SECRET && process.env.DATABASE_URL);
  return <main className={styles.shell}>
    <section className={styles.card}>
      <Link href="/">← Lighter 홈</Link>
      {session?.user ? <>
        <h1>내 계정</h1>
        <p>{session.user.email ?? session.user.name}</p>
        <Link href="/start">프로젝트 열기</Link>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
          <button>로그아웃</button>
        </form>
      </> : <LoginForm credentials={credentials} google={credentials && googleConfigured()} />}
    </section>
  </main>;
}
