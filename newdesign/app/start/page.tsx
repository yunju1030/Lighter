import Link from "next/link";
import { TeamSurface } from "../../components/team-entry";

export default function Home() {
  return <TeamSurface>
    <h1>프로젝트 시작하기</h1>
    <div className="start-options">
      <Link className="import-primary" href="/personal">개인으로 시작</Link>
      <Link className="import-secondary" href="/teams">팀으로 시작</Link>
    </div>
  </TeamSurface>;
}
