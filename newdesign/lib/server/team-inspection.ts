import "server-only";
import type { NextRequest } from "next/server";
import { readProject } from "../import-project";
import { extractCodeGraph } from "../journey-extract";
import { personalCriteriaVersion } from "../personal-criteria";
import { inspectImportScopes, type PersonalImportCheckpoint } from "../personal-import-review";
import { database } from "../../server/db";
import { inspectScope } from "./inspect-scope";
import { personalEvidenceVersion } from "./personal-evidence";
import { readTeamWorktree } from "./team-editing";
import { getTeamArchive, getTeamProject, teamJson } from "./team-projects";

// Persist only adjudicated scope results. The local parse contains the full source texts.
function saveProgress(checkpoint: PersonalImportCheckpoint, version: string) {
  return { version, evidence: checkpoint.version, completed: [...checkpoint.completed],
    limitations: [...checkpoint.limitations], decisions: [...checkpoint.decisions ?? []],
    excluded: [...checkpoint.excluded ?? []], navigation: [...checkpoint.navigation ?? []] };
}

export async function inspectTeam(request: NextRequest, id: string, version: string) {
  const started = Date.now();
  const team = await getTeamProject(request, id);
  if (!team) return teamJson({ error: "팀 프로젝트에 접근할 수 없습니다." }, 404);
  if (team.snapshot.project.figma) return teamJson({ error: "ZIP 작업본을 선택해 주세요." }, 400);
  const stale = () => teamJson({ error: "최신 작업본을 불러오는 중입니다." }, 409);
  if (team.workVersion !== version) return stale();

  const evidence = personalEvidenceVersion();
  const cached = team.snapshot.inspectionCache;
  if (cached?.version === version && cached.review.criterionVersion === personalCriteriaVersion && cached.review.evidenceVersion === evidence) {
    return teamJson({ version, review: cached.review });
  }

  // Coordinate browsers and server instances without holding a DB connection through model calls.
  // A crashed invocation cannot block later attempts beyond its function execution limit.
  const token = crypto.randomUUID();
  const db = database();
  const claim = await db.query(
    `UPDATE lighter_team_projects SET snapshot = jsonb_set(snapshot, '{inspectionLease}',
       jsonb_build_object('token', $3::text, 'version', $2::text, 'until', now() + interval '5 minutes'))
     WHERE id = $1 AND work_version = $2::bigint AND (
       snapshot #>> '{inspectionLease,version}' IS DISTINCT FROM $2::text
       OR (snapshot #>> '{inspectionLease,until}')::timestamptz < now())
       AND NOT COALESCE((snapshot #>> '{inspectionCache,version}') = $2::text AND
         (snapshot #>> '{inspectionCache,review,criterionVersion}') = $4 AND
         (snapshot #>> '{inspectionCache,review,evidenceVersion}') = $5, false)
       RETURNING snapshot->'inspectionProgress' AS progress`,
    [id, version, token, personalCriteriaVersion, evidence]);
  if (!claim.rowCount) return teamJson({ version }, 202);

  try {
    const tree = await readTeamWorktree(request, id);
    if (!tree || tree.version !== version) return stale();
    const archive = await getTeamArchive(request, id);
    if (!archive) return teamJson({ error: "팀 파일을 열 수 없습니다." }, 404);
    const { blobs } = await readProject(new File([archive], "team-project.zip"), () => {});
    for (const [key, data] of Object.entries(tree.files)) {
      blobs[key] = new Blob([Uint8Array.from(Buffer.from(data, "base64"))]);
    }
    // The shared import inspector reads its input as an immutable snapshot.
    // Point that view (only) at the active bytes of this specific work version.
    const project = { ...tree.project, files: tree.project.files.map((f) => ({ ...f, originalVersionId: f.workingVersionId })) };
    const analysis = team.snapshot.analysis;
    const record = { ...team.snapshot, project, blobs, analysis: analysis && version !== "0"
      ? { ...analysis, graph: await extractCodeGraph(project, blobs) } : analysis };
    const savedProgress: ReturnType<typeof saveProgress> | null = claim.rows[0].progress;
    const previous = savedProgress?.version === version && savedProgress.evidence === evidence ? savedProgress : undefined;
    const checkpoint: PersonalImportCheckpoint = { version: evidence, completed: new Map(previous?.completed),
      limitations: new Map(previous?.limitations), decisions: new Map(previous?.decisions),
      excluded: new Map(previous?.excluded), navigation: new Map(previous?.navigation) };
    const scopes = inspectImportScopes(record, checkpoint, {
      version: async () => evidence,
      inspect: (body) => inspectScope(body, AbortSignal.any([request.signal, AbortSignal.timeout(65_000)])),
    });
    let scope = await scopes.next();
    let processed = 0;
    while (!scope.done) {
      const progress = await db.query(
        `UPDATE lighter_team_projects SET snapshot = jsonb_set(snapshot, '{inspectionProgress}', $4::jsonb)
         WHERE id = $1 AND work_version = $2::bigint AND snapshot #>> '{inspectionLease,token}' = $3`,
        [id, version, token, JSON.stringify(saveProgress(checkpoint, version))]);
      if (!progress.rowCount) return stale();
      // Leave time for an entire model call and the conditional commit. A teammate
      // can resume from the last completed scope after a retry or closed tab.
      if (++processed >= 3 || Date.now() - started >= 180_000) {
        const response = teamJson({ version }, 202);
        response.headers.set("Retry-After", "0");
        return response;
      }
      scope = await scopes.next();
    }
    const review = scope.value;
    const saved = await db.query(
      `UPDATE lighter_team_projects SET snapshot = jsonb_set(snapshot - 'inspectionLease' - 'inspectionProgress', '{inspectionCache}', $4::jsonb)
       WHERE id = $1 AND work_version = $2::bigint AND snapshot #>> '{inspectionLease,token}' = $3`,
      [id, version, token, JSON.stringify({ version, review })]);
    return saved.rowCount ? teamJson({ version, review }) : stale();
  } finally {
    await db.query(`UPDATE lighter_team_projects SET snapshot = snapshot - 'inspectionLease'
      WHERE id = $1 AND snapshot #>> '{inspectionLease,token}' = $2`, [id, token]);
  }
}
