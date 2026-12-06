import type { ReactNode } from "react";
import { libraryFolders, libraryPatterns } from "../../../app/library-content";
import { ArchiveRoom } from "../../components/archive/archive-room";

const catalog = libraryPatterns.map(({ routeId, name, group, definition, assets }) => ({
  routeId, name, group, definition, illustration: "/pattern-library/" + assets.case.path,
}));

export default function ArchiveLayout({ children }: { children: ReactNode }) {
  return <ArchiveRoom items={catalog} folders={libraryFolders}>{children}</ArchiveRoom>;
}
