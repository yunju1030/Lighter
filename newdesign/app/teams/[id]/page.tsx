import { OpenTeamProject } from "../../../components/open-team-project";

export default async function TeamPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ resume?: string }>;
}) {
  const { id } = await params;
  return <OpenTeamProject key={id} id={id} resume={(await searchParams).resume === "1"} />;
}
