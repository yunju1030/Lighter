"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Project } from "../lib/domain";
import { recentProjects } from "../lib/project-storage";
import type { TeamLink, TeamProject } from "../lib/team-project";

export function ProjectImportLinks({ project, team, showFigma = true }: {
  project: Project; team?: TeamProject; showFigma?: boolean;
}) {
  const group = team?.groupId ?? (project.parentProjectId ?? project.id).slice(8);
  const [local, setLocal] = useState<TeamLink[]>([]);
  useEffect(() => {
    if (team) return;
    let current = true;
    void recentProjects().then((records) => {
      if (current) setLocal(records.filter((record) => (record.parentProjectId ?? record.id).slice(8) === group)
        .map(({ id, name }) => ({ id: id.slice(8), name })));
    }).catch(() => {});
    return () => { current = false; };
  }, [group, team]);
  const importPath = (team ? "/teams/new" : "/personal") + "?" + new URLSearchParams({ parent: group });
  const reviews = (team?.reviews ?? local).filter(({ id }) => id !== project.id.slice(8));
  return <div className="project-import-links">
    <Link className="import-secondary" href={importPath}>ZIP 파일 가져오기</Link>
    {showFigma && <Link className="import-secondary" href={importPath + "&import=figma"}>Figma에서 가져오기</Link>}
    {!!reviews.length && <details>
      <summary>프로젝트의 다른 작업</summary>
      <ul>{reviews.map(({ id, name }) => <li key={id}><Link href={(team ? "/teams/" : "/projects/") + id}>{name}</Link></li>)}</ul>
    </details>}
  </div>;
}
