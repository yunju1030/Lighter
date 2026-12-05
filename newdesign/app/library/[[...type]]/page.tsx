import { Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@fontsource-variable/noto-sans-kr";
import "@fontsource/space-mono/700.css";
import { LibraryDetail, LibraryHome } from "../../../../app/library";
import { libraryFolders, libraryPatterns } from "../../../../app/library-content";
import styles from "./library-shell.module.css";

export const metadata = { title: "다크패턴 라이브러리 · Lighter" };

export default async function Library({ params }: { params: Promise<{ type?: string[] }> }) {
  const { type = [] } = await params;
  if (type.length > 1) notFound();
  const header = <header className={styles.header}>
    <Link className={styles.brand} href="/"><span><Search size={18} aria-hidden="true" /></span> LIGHTER</Link>
    <nav aria-label="전역 메뉴">
      <Link href="/personal#personal-projects-title">내 프로젝트</Link>
      <Link href="/library">다크패턴 라이브러리</Link>
    </nav>
    <Link className={styles.login} href="/auth">로그인 / 회원가입</Link>
  </header>;
  if (!type.length) return <div className={styles.shell}><LibraryHome header={header} /></div>;
  const folder = libraryFolders.find(({ slug }) => slug === type[0]);
  const selected = libraryPatterns.find(({ group, routeId }) => folder ? group === folder.name : routeId === type[0]);
  if (!selected) notFound();
  return <div className={styles.shell}><LibraryDetail selected={selected} context="" header={header} /></div>;
}
