import { ProjectEntry } from "../../../../components/project-entry";

export default async function NewTeamPage({ searchParams }: PageProps<"/teams/new">) {
  const query = await searchParams;
  return <ProjectEntry team entryLayout initialQuery={{ import: query.import, parent: query.parent }} />;
}
