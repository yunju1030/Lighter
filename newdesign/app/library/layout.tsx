import { Zap } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import entry from "../../components/entry/entry.module.css";

export default function LibraryLayout({ children }: { children: ReactNode }) {
  return <div className={entry.surface}>
    <header className={entry.header}>
      <Link href="/" prefetch={false} className={entry.brand}>
        <span><Zap size={17} fill="currentColor" aria-hidden="true" /></span>
        Lighter
      </Link>
    </header>
    {children}
  </div>;
}
