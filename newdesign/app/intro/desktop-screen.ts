import { caseFolders } from "./cases";

export const libraryShortcut = "Library";

export type DesktopRoute = "root" | { folder: number; file?: number } | null;
export type DesktopAction = "start" | "open" | "close" | "back" | `folder:${number}` | `file:${number}`;

export function nextRoute(route: DesktopRoute, action: DesktopAction): DesktopRoute {
  if (action === "open") return "root";
  if (action === "close") return null;
  if (action === "back") return route && route !== "root" && route.file !== undefined
    ? { folder: route.folder } : "root";
  if (action.startsWith("folder:")) return { folder: Number(action.slice(7)) };
  if (action.startsWith("file:") && route && route !== "root") {
    return { folder: route.folder, file: Number(action.slice(5)) };
  }
  return route;
}

export function casePage(route: DesktopRoute) {
  const folder = route && route !== "root" ? caseFolders[route.folder] : undefined;
  const file = folder && route && route !== "root" && route.file !== undefined ? folder.cases[route.file] : undefined;
  return { folder, file, path: [libraryShortcut, folder?.name, file?.title].filter(Boolean).join(" / ") };
}

type Surface = CanvasRenderingContext2D;
type Area = { action: DesktopAction; x: number; y: number; w: number; h: number; label: string };

export function desktopAreas(route: DesktopRoute): Area[] {
  if (!route) return [
    { action: "start", x: 62, y: 74, w: 108, h: 26, label: "프로젝트 시작" },
    { action: "open", x: 15, y: 17, w: 40, h: 32, label: libraryShortcut },
  ];
  const { folder, file } = casePage(route);
  const areas: Area[] = [{ action: "close", x: 195, y: 25, w: 13, h: 12, label: "창 닫기" }];
  if (route !== "root") areas.push({ action: "back", x: 26, y: 42, w: 36, h: 11, label: "뒤로 가기" });
  if (!folder) caseFolders.forEach((entry, index) => areas.push({
    action: `folder:${index}`, x: 29 + (index % 2) * 89, y: 64 + Math.floor(index / 2) * 21,
    w: 85, h: 16, label: entry.name,
  }));
  else if (!file) folder.cases.forEach((entry, index) => areas.push({
    action: `file:${index}`, x: 29, y: 64 + index * 24, w: 174, h: 20, label: entry.title,
  }));
  return areas;
}

function box(ctx: Surface, x: number, y: number, w: number, h: number, color: string, border?: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = .6;
    ctx.strokeRect(x + .3, y + .3, w - .6, h - .6);
  }
}

function text(ctx: Surface, value: string, x: number, y: number, size: number, color: string, bold = false, max?: number) {
  ctx.font = `${bold ? 700 : 500} ${size}px "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif`;
  ctx.fillStyle = color;
  if (max) {
    let label = value;
    while (label && ctx.measureText(label + (label !== value ? "…" : "")).width > max) label = label.slice(0, -1);
    ctx.fillText(label + (label !== value ? "…" : ""), x, y);
  } else ctx.fillText(value, x, y);
}

function folderIcon(ctx: Surface, x: number, y: number, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  box(ctx, 1, 2, 8, 4, "#f6cb65", "#ba812d");
  box(ctx, 1, 5, 19, 12, "#dfa84a", "#ae762d");
  box(ctx, 4, 4, 14, 9, "#fffef4", "#e6d8b0");
  box(ctx, 6, 6, 9, .6, "#a3b9c8");
  box(ctx, 0, 8, 20, 10, "#ffcf65", "#ae762d");
  box(ctx, 1, 9, 18, 1, "#ffe59d");
  ctx.restore();
}

export function drawDesktop(ctx: Surface, route: DesktopRoute, hover: DesktopAction | null) {
  ctx.save();
  ctx.textBaseline = "middle";
  const areas = desktopAreas(route);
  if (!route) {
    const icon = areas[1];
    if (hover === "open") box(ctx, icon.x, icon.y, icon.w, icon.h, "#103b6d82", "#b6dbf5");
    folderIcon(ctx, 25, 21);
    ctx.shadowColor = "#061e39";
    ctx.shadowBlur = 1.6;
    ctx.textAlign = "center";
    text(ctx, icon.label, icon.x + icon.w / 2, 45, 6.2, "#fff", true);
  } else {
    const { folder, file, path } = casePage(route);
    ctx.shadowColor = "#07162a";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    box(ctx, 22, 23, 188, 128, "#fffef8");
    ctx.shadowBlur = ctx.shadowOffsetY = 0;
    box(ctx, 22, 23, 188, 127, "#fffef8", "#3166a5");
    const gradient = ctx.createLinearGradient(0, 23, 0, 39);
    gradient.addColorStop(0, "#4f9be0");
    gradient.addColorStop(.53, "#2064ac");
    gradient.addColorStop(1, "#2d78c0");
    ctx.fillStyle = gradient;
    ctx.fillRect(23, 24, 186, 15);
    folderIcon(ctx, 27, 28, .42);
    text(ctx, "Lighter 사례 탐색기", 38, 32, 7, "#fff", true);
    box(ctx, 195, 25, 13, 12, hover === "close" ? "#e5825c" : "#bd513b", "#ffe9db");
    text(ctx, "×", 198.5, 31.5, 8.5, "#fff", true);
    box(ctx, 23, 39, 186, 17, "#f1f1e3", "#c8d1c4");
    box(ctx, 26, 42, 36, 11, hover === "back" ? "#e0f3ee" : "#fafbf5", "#b0beaa");
    text(ctx, "← 뒤로 가기", 28.2, 47.8, 5.8, route === "root" ? "#647770" : "#163b43", true);
    box(ctx, 65, 42, 141, 11, "#fff", "#adbcc8");
    text(ctx, "경로  " + path, 67, 48, 5.6, "#35506d", false, 136);
    for (const area of areas.slice(route === "root" ? 1 : 2)) {
      box(ctx, area.x, area.y, area.w, area.h, hover === area.action ? "#e1f0ff" : "#fcfdf9", "#b4c5d0");
      if (!folder) folderIcon(ctx, area.x + 4, area.y + 3, .61);
      else {
        box(ctx, area.x + 5, area.y + 4, 8, 11, "#f0f7ff", "#6c88a5");
        box(ctx, area.x + 6, area.y + 8, 5, .6, "#94b6cd");
        box(ctx, area.x + 6, area.y + 11, 5, .6, "#94b6cd");
      }
      text(ctx, area.label, area.x + 20, area.y + area.h / 2, 6.6, "#142d4a", true, area.w - 23);
    }
    if (file) {
      box(ctx, 29, 62, 27, 9, "#fff0be", "#cfb568");
      text(ctx, "예시 데이터", 31, 67, 5.35, "#5b4513", true);
      text(ctx, file.title, 29, 78, 7.45, "#152b45", true, 174);
      function paragraph(label: string, value: string, y: number) {
        text(ctx, label, 29, y, 6.2, "#205689", true);
        let line = "";
        ctx.font = '500 6.2px "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
        for (const word of value.split(" ")) {
          if (line && ctx.measureText(line + " " + word).width > 145) {
            text(ctx, line, 57, y, 6.2, "#223750");
            line = word;
            y += 9.2;
          } else line += (line ? " " : "") + word;
        }
        text(ctx, line, 57, y, 6.2, "#223750");
        return y + 13;
      }
      paragraph("문제 지점", file.issue, paragraph("상황", file.situation, 92));
    }
  }
  ctx.restore();
}
