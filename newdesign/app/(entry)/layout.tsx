import type { ReactNode } from "react";
import { connection } from "next/server";
import { EntryShell } from "../../components/entry/entry-shell";
import styles from "../../components/entry/entry.module.css";
import { auth, authConfigured, signOut, validAccountId } from "../../server/auth";

export default async function EntryLayout({ children }: { children: ReactNode }) {
  await connection();
  const session = authConfigured() ? await auth() : null;
  const accountActions = validAccountId(session?.user?.id) && <>
    {session?.user?.email && <span className={styles.accountEmail}>{session.user.email}</span>}
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
      <button type="submit">로그아웃</button>
    </form>
  </>;
  return <EntryShell accountActions={accountActions}>{children}</EntryShell>;
}
