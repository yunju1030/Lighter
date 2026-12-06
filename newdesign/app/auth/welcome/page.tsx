import Link from "next/link";
import { redirect } from "next/navigation";
import { Zap } from "lucide-react";
import { authReturn } from "../../../lib/auth-return";
import { auth, authConfigured, validAccountId } from "../../../server/auth";
import entry from "../../../components/entry/entry.module.css";
import styles from "./welcome.module.css";
import { Welcome } from "./welcome";

export const dynamic = "force-dynamic";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = authReturn((await searchParams).next);
  const session = authConfigured() ? await auth() : null;
  const id = session?.user?.id;
  if (!session?.signupWelcome || !id || !validAccountId(id)) redirect(next);

  return <div className={entry.surface}>
    <header className={entry.header}>
      <Link href="/projects" prefetch={false} className={entry.brand}><span><Zap size={17} fill="currentColor" aria-hidden="true" /></span>Lighter</Link>
    </header>
    <main className={styles.shell}>
      <Welcome key={id} accountId={id} next={next} />
    </main>
  </div>;
}
