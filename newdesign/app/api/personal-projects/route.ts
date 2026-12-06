import { listPersonal, withPersonalAccount } from "../../../lib/server/personal-projects";
import { teamJson } from "../../../lib/server/team-projects";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withPersonalAccount(request, async owner => teamJson({ projects: await listPersonal(owner) }));
}
