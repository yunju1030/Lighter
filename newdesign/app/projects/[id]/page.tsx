import { OpenProject } from "../../../components/project-entry";
import { signedInAccountId } from "../../../server/auth";

export default async function ProjectPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ resume?: string; device?: string }>;
}) {
  const [{ id }, account, query] = await Promise.all([params, signedInAccountId(), searchParams]);
  return <OpenProject key={`${account ?? "guest"}/${id}/${query.device ?? ""}`} id={id}
    account={query.device === "1" ? undefined : account} resume={query.resume === "1"} />;
}
