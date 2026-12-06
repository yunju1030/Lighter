import type { ReactNode } from "react";
import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { EntryShell } from "../../components/entry/entry-shell";
import styles from "../../components/entry/entry.module.css";
import { auth, authConfigured, signOut, validAccountId } from "../../server/auth";

export default async function EntryLayout({ children }: { children: ReactNode }) {
  await connection();
  const session = authConfigured() ? await auth() : null;
  const accountNav = validAccountId(session?.user?.id) && <nav className={styles.accountNav} aria-label="계정">
    <Link href="/projects"><CircleUserRound size={17} aria-hidden="true" />내 프로젝트</Link>
    {session?.user?.email && <span className={styles.accountEmail}>{session.user.email}</span>}
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
      <button type="submit">로그아웃</button>
    </form>
  </nav>;
  return <EntryShell accountNav={accountNav}>{children}</EntryShell>;
}
