import { OpenTeamProject } from "../../../components/open-team-project";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpenTeamProject key={id} id={id} />;
}
