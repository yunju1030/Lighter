"use client";

import { useState } from "react";
import type { TeamProject } from "../lib/team-project";

export function TeamProjectAccess({ member, code }: Pick<TeamProject, "member" | "code">) {
  const [copyStatus, setCopyStatus] = useState("");
  return <div className="team-access">
    <span>{member.displayName} · 팀 프로젝트</span>
    {code && <div className="team-code">
      <label>참여 코드 <input readOnly value={code.match(/.{1,4}/g)?.join("-") ?? code} onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" className="import-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(code); setCopyStatus("복사됨"); }
        catch { setCopyStatus("코드를 선택해 복사해 주세요."); }
      }}>복사</button>
      {copyStatus && <small role="status">{copyStatus}</small>}
    </div>}
  </div>;
}
