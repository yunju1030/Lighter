import { OpenProject } from "../../../components/project-entry";
import { signedInAccountId } from "../../../server/auth";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, account] = await Promise.all([params, signedInAccountId()]);
  return <OpenProject key={`${account ?? "guest"}/${id}`} id={id} account={account} />;
}
