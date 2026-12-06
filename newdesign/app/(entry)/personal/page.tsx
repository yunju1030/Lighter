import { ProjectEntry } from "../../../components/project-entry";
import { signedInAccountId } from "../../../server/auth";

export default async function PersonalPage({ searchParams }: PageProps<"/personal">) {
  const [query, account] = await Promise.all([searchParams, signedInAccountId()]);
  return <ProjectEntry key={account ?? "guest"} entryLayout account={account} initialQuery={{ import: query.import, parent: query.parent }} />;
}
