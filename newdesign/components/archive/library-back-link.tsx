"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function LibraryBackLink({ routeId, fallback, categories }: { routeId: string; fallback: string; categories: string[] }) {
  const previous = useSyncExternalStore(subscribe, () => {
    try {
      const view = JSON.parse(sessionStorage.getItem("lighter:library:return:/library/" + routeId) ?? "null");
      const permitted = ["/library", ...categories.map(slug => "/library/" + slug)];
      return permitted.includes(view?.path) && !location.search ? view.path as string : fallback;
    } catch { return fallback; }
  }, () => fallback);
  return <Link href={previous} scroll={false}><ArrowLeft size={15} aria-hidden="true" /> 유형 목록</Link>;
}
