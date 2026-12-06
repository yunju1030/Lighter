import type { ReactNode } from "react";
import { EditorialShell } from "../../components/archive/editorial-shell";

export default function ArchiveLayout({ children }: { children: ReactNode }) {
  return <EditorialShell>{children}</EditorialShell>;
}
