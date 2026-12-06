import { ProjectEntry } from "../../../components/project-entry";
import { signedInAccountId } from "../../../server/auth";

export default async function PersonalPage() {
  const account = await signedInAccountId();
  return <ProjectEntry key={account ?? "guest"} entryLayout account={account} />;
}
