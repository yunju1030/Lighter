import { ProjectEntry } from "../../../../components/project-entry";

import { auth, authConfigured } from "../../../../server/auth";

export default async function NewTeamPage({ searchParams }: PageProps<"/teams/new">) {
  const [query, session] = await Promise.all([searchParams, authConfigured() ? auth() : null]);
  const memberName = (session?.user?.name || session?.user?.email || "").split("@")[0].trim().slice(0, 40);
  return <ProjectEntry team entryLayout defaultMemberName={memberName} initialQuery={{ import: query.import, parent: query.parent }} />;
}
