import type { ReactNode } from "react";
import { EntryShell } from "../../components/entry/entry-shell";

export default function EntryLayout({ children }: { children: ReactNode }) {
  return <EntryShell>{children}</EntryShell>;
}
