"use client";

import { useEffect, useState } from "react";
import type { InspectionResponse } from "../lib/inspection";

type SectionKey = keyof InspectionResponse["sections"];

const sectionTitles: Record<SectionKey, string> = {
  observations: "관찰 사실",
  candidateTypes: "후보 유형",
  references: "관련 근거",
};

export function InspectionSummary() {
  const [result, setResult] = useState<InspectionResponse | "unavailable" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadStatus() {
      try {
        const response = await fetch("/api/inspection", { signal: controller.signal });
        if (!response.ok) throw new Error("Inspection status unavailable");
        const status: InspectionResponse = await response.json();
        if (status.status !== "not-connected") throw new Error("Unexpected inspection status");
        if (!controller.signal.aborted) setResult(status);
      } catch {
        if (!controller.signal.aborted) setResult("unavailable");
      }
    }
    void loadStatus();
    return () => controller.abort();
  }, []);

  const sectionKeys = Object.keys(result && result !== "unavailable" ? result.sections : sectionTitles) as SectionKey[];

  return (
    <>
      <p className="inspection-status" role="status">
        {result === null
          ? "검사 연결 상태 확인 중"
          : result === "unavailable"
            ? "검사 연결 상태를 불러오지 못했습니다."
            : "전체 프로젝트 검사 기능은 아직 연결되지 않았습니다."}
      </p>
      {sectionKeys.map((key) => (
        <section className="review-section" key={key}>
          <h4>{sectionTitles[key]}</h4>
        </section>
      ))}
    </>
  );
}
