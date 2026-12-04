"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

type Folder = { slug: string; name: string; description: string };

export function LibraryPicker({ folders }: { folders: Folder[] }) {
  const [index, setIndex] = useState(0);
  const folder = folders[index];
  const move = (step: number) => setIndex((current) => (current + step + folders.length) % folders.length);

  return <div className="pattern-picker">
    <div className="pattern-carousel" role="group" aria-label="라이브러리 폴더">
      <button className="pattern-arrow" type="button" aria-label="이전 폴더" onClick={() => move(-1)}><ChevronLeft /></button>
      <div className="pattern-folder">
        <div className="pattern-folder-art" data-folder={folder.slug} aria-hidden="true">
          <div className="pattern-folder-paper" />
          <div className="pattern-folder-front" />
        </div>
        <p className="pattern-folder-label" aria-live="polite">{String(index + 1).padStart(2, "0")} · {folder.name}</p>
      </div>
      <button className="pattern-arrow" type="button" aria-label="다음 폴더" onClick={() => move(1)}><ChevronRight /></button>
    </div>
    <section className="pattern-folder-copy">
      <h2>{folder.name}</h2>
      <div className="pattern-folder-descriptions">
        {folders.map(({ slug, description }) => <p key={slug} aria-hidden={slug !== folder.slug}>{description}</p>)}
      </div>
      <Link className="pattern-action" href={"/library/" + folder.slug}>자세히 보기 <ArrowRight size={18} aria-hidden="true" /></Link>
    </section>
  </div>;
}
