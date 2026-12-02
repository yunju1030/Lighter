"use client";

import { useEffect, useState } from "react";
import { validRegion, type ImageRegion } from "./types";

export type ImageOverlay = ImageRegion & { text: string };
type History = { key: string; entries: ImageOverlay[][]; index: number };

export function useImageOverlays(project: string, scan: string) {
  const key = "lighter.image-overlays:" + project + ":" + scan;
  const [history, setHistory] = useState<History>();
  const [status, setStatus] = useState("");
  useEffect(() => {
    let overlays: ImageOverlay[] = [];
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(stored)) overlays = stored.filter((item) => item && validRegion(item) && typeof item.text === "string").slice(0,50);
    } catch {
      setStatus("이 브라우저에서 수정 내역을 읽을 수 없어요.");
    }
    setHistory({ key, entries:[overlays], index:0 });
  }, [key]);
  const current = history?.key === key ? history : undefined;
  const items = current?.entries[current.index] ?? [];

  function store(next: History) {
    try {
      localStorage.setItem(key, JSON.stringify(next.entries[next.index]));
      setHistory(next);
      setStatus("이 브라우저에 저장 완료");
      return true;
    } catch {
      setStatus("수정 내역을 저장할 수 없어요.");
      return false;
    }
  }

  return {
    items, status,
    canUndo: Boolean(current && current.index > 0),
    canRedo: Boolean(current && current.index < current.entries.length - 1),
    apply(item: ImageOverlay) {
      if (!current || !validRegion(item) || !item.text.trim() || items.length >= 50) return false;
      return store({ key, entries:[...current.entries.slice(0,current.index+1), [...items,item]], index:current.index+1 });
    },
    move(step: -1 | 1) {
      if (!current) return;
      const index = current.index + step;
      if (index >= 0 && index < current.entries.length) store({ ...current,index });
    },
  };
}

export function drawOverlays(canvas: HTMLCanvasElement, image: HTMLImageElement, items: ImageOverlay[]) {
  const { naturalWidth:width, naturalHeight:height } = image;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context || !width || !height) throw new Error("이미지를 합성할 수 없어요.");
  context.drawImage(image,0,0);
  for (const item of items) {
    const x = item.x*width, y = item.y*height, w = item.width*width, h = item.height*height;
    context.fillStyle = "#ffffff";
    context.fillRect(x,y,w,h);
    context.fillStyle = "#0f172a";
    context.font = `600 ${Math.max(1,h*.46)}px "Noto Sans KR Variable", "Malgun Gothic", sans-serif`;
    context.textBaseline = "middle";
    context.textAlign = "center";
    context.fillText(item.text,x+w/2,y+h/2,w*.9);
  }
}
