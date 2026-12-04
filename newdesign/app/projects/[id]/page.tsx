import { OpenProject } from "../../../components/project-entry";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpenProject key={id} id={id} />;
}
