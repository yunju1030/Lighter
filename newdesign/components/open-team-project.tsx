"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readProject, type SavedProject } from "../lib/import-project";
import { restoreProjectView } from "../lib/project-storage";
import type { TeamProject } from "../lib/team-project";
import { dismissHandoff } from "./entry/project-projection";
import { TeamSurface } from "./team-entry";
import { useSharedTeamEditing } from "./team-editing";
import { TeamCommentProvider } from "./team-comments";
import { Workspace } from "./workspace";
import { loginHref } from "../lib/auth-return";

export function OpenTeamProject({ id }: { id: string }) {
  const [team, setTeam] = useState<{ metadata: TeamProject; record: SavedProject } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const endpoint = "/api/teams/" + encodeURIComponent(id);
    const options = { cache: "no-store", signal: controller.signal } as const;
    async function open() {
      const response = await fetch(endpoint, options);
      const metadata = await response.json();
      if (!response.ok) throw new Error(metadata.error);
      const archive = await fetch(endpoint + "?archive=1", options);
      if (!archive.ok) throw new Error("팀 파일을 열 수 없습니다. 입장 상태를 확인한 뒤 다시 시도해 주세요.");
      const shared: TeamProject = metadata;
      // The original ZIP remains immutable. The live worktree supplies subsequent bytes.
      const draft = await readProject(new File([await archive.blob()], "team-project.zip"), () => {});
      if (shared.snapshot.project.versions.some(({ bytesRef, parentId }) => parentId === null && !draft.blobs[bytesRef])) {
        throw new Error("팀 원본 파일을 읽지 못했습니다.");
      }
      if (!controller.signal.aborted) setTeam({ metadata: shared,
        record: restoreProjectView({ ...shared.snapshot, blobs: draft.blobs, canvasView: { journeyIndex: shared.snapshot.project.figma ? null : "summary" } }) });
    }
    void open().catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        dismissHandoff("/teams/" + id);
        setError(reason instanceof Error && /[가-힣]/.test(reason.message) ? reason.message : "팀 프로젝트를 열 수 없습니다. 다시 시도해 주세요.");
      }
    });
    return () => controller.abort();
  }, [id, retry]);

  if (error) return <TeamSurface>
    <h1>팀 프로젝트를 열 수 없습니다</h1>
    <p className="import-error" role="alert">{error}</p>
    <div className="start-options">
      <Link className="import-secondary" href="/teams/join">코드로 참여하기</Link>
      <Link className="import-secondary" href={loginHref("/teams/" + id)}>Lighter 계정으로 로그인</Link>
      <button type="button" className="import-secondary" onClick={() => { setError(""); setRetry((value) => value + 1); }}>다시 시도</button>
    </div>
  </TeamSurface>;
  if (!team) return <TeamSurface><p role="status">공유 프로젝트를 여는 중입니다.</p></TeamSurface>;
  return <TeamCommentProvider key={id} id={id}>
    <SharedWorkspace id={id} original={team.record} metadata={team.metadata} />
  </TeamCommentProvider>;
}

function SharedWorkspace({ id, original, metadata }: { id: string; original: SavedProject; metadata: TeamProject }) {
  const editing = useSharedTeamEditing(id, original);
  if (editing.version === "-1") return <TeamSurface><p role="status">공유 작업본을 불러오는 중입니다.</p></TeamSurface>;
  return <Workspace record={original} team={metadata} teamEditing={editing} />;
}
