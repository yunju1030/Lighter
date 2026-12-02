"use client";

import { useState } from "react";
import type { Severity } from "../inspection-rules";

export function useInspectionMarkers() {
  const [red, setRed] = useState(true);
  const [yellow, setYellow] = useState(true);
  return { red, yellow, controls: <span className="inspection-filters">
    <label><input type="checkbox" checked={red} onChange={event => setRed(event.target.checked)} /> ! 경고</label>
    <label><input type="checkbox" checked={yellow} onChange={event => setYellow(event.target.checked)} /> ? 주의</label>
  </span> };
}

export function InspectionMarker({ severity = "yellow", summary, selected, x, y, select, markerRef }: {
  severity?: Severity; summary: string; selected: boolean; x: number; y: number; select: () => void;
  markerRef?: (node: HTMLButtonElement | null) => void;
}) {
  return <button type="button" ref={markerRef} className={"image-marker inspection-marker " + severity} aria-label={summary}
    aria-pressed={selected} style={{left:x*100+"%",top:y*100+"%"}} onClick={event => { event.stopPropagation(); select(); }}>
    {severity === "red" ? "!" : "?"}<span className="inspection-summary" aria-hidden="true">{summary}</span>
  </button>;
}
