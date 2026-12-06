import { cardFace, desktopAreas, desktopCopy, tracks, type DesktopAction, type DesktopRoute } from "./desktop-apps";

type Surface = CanvasRenderingContext2D;
const ink = "#19354b";
const navy = "#163746";
const mint = "#98f4df";

function rect(c: Surface, x: number, y: number, w: number, h: number, fill: string) {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
}

function label(c: Surface, value: string, x: number, y: number, size = 7, color = ink, bold = false) {
  c.font = `${bold ? 700 : 500} ${size}px "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif`;
  c.fillStyle = color;
  c.fillText(value, x, y);
}

const sprites = {
  star: ["...#...", "...#...", ".#####.", "..###..", "..###..", ".##.##."],
  note: ["..####", "..#..#", "..#..#", "###.##", "##..##"],
  pad: [".######.", "########", "##.#####", "#...##.#", "##.##.##", "###..###", "##....##"],
  heart: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  moon: ["..###.", ".###..", "###...", "###...", ".###.#", "..###."],
  cards: ["#####..", "#...#..", "#.#####", "###...#", "..#.#.#", "..#...#", "..#####"],
};

function sprite(c: Surface, key: keyof typeof sprites, x: number, y: number, pixel: number, color: string) {
  sprites[key].forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === "#") rect(c, x + i * pixel, y + j * pixel, pixel, pixel, color);
  });
}

function icon(c: Surface, action: DesktopAction, x: number, y: number) {
  if (action === "music" || action === "arcade") {
    const music = action === "music";
    const edge = music ? "#845520" : "#275b62";
    rect(c, x + 1, y, 8, 3, edge);
    rect(c, x + 1, y + 2, 20, 13, edge);
    rect(c, x + 2, y + 1, 6, 3, music ? "#f5c76a" : "#9cded2");
    rect(c, x + 4, y + 3, 15, 8, "#fffcdf");
    rect(c, x, y + 6, 22, 11, edge);
    rect(c, x + 1, y + 7, 20, 9, music ? "#f7c75b" : "#77d3c6");
    rect(c, x + 1, y + 7, 20, 1, music ? "#ffe69f" : "#c4fff2");
    sprite(c, music ? "note" : "pad", x + 8, y + 8, .92, edge);
  } else {
    rect(c, x + 2, y, 16, 19, "#39456a");
    rect(c, x + 3, y + 1, 14, 16, "#b9c5f5");
    rect(c, x + 5, y + 3, 10, 9, "#38436a");
    sprite(c, "star", x + 6.5, y + 4, 1, "#ffdb85");
    rect(c, x + 5, y + 14, 7, 1, "#576698");
    rect(c, x + 14, y + 13, 2, 2, "#6173a1");
  }
}

function tape(c: Surface, color: string) {
  rect(c, 36, 58, 61, 40, "#1d3642");
  rect(c, 37, 59, 59, 38, color);
  rect(c, 40, 62, 53, 23, "#fff5dc");
  rect(c, 40, 63, 53, 2, color);
  rect(c, 45, 72, 43, 8, "#30434b");
  for (const x of [47, 78]) {
    rect(c, x, 70, 8, 11, "#819299"); rect(c, x - 1, 72, 10, 7, "#c6d1cb");
    rect(c, x + 2, 73, 4, 5, "#293a43");
  }
  rect(c, 47, 90, 39, 7, "#586a71");
  rect(c, 52, 93, 4, 3, "#212f3c"); rect(c, 77, 93, 4, 3, "#212f3c");
}

export function drawDesktop(c: Surface, route: DesktopRoute, hover: DesktopAction | null) {
  c.save();
  c.textBaseline = "middle";
  const areas = desktopAreas(route);
  if (!route) {
    for (const a of areas.slice(1)) {
      const cx = a.x + a.w / 2;
      if (hover === a.action) rect(c, a.x, a.y, a.w, a.h, "#15385888");
      icon(c, a.action, cx - 11, a.y + 1);
      c.textAlign = "center";
      c.shadowColor = "#132335"; c.shadowBlur = 2; c.shadowOffsetY = .7;
      label(c, a.label, cx, a.y + 25, 6.8, "#fff", true);
      c.shadowBlur = c.shadowOffsetY = 0;
    }
    c.restore();
    return;
  }
  const copy = desktopCopy(route);
  rect(c, 26, 26, 182, 124, "#162d4260");
  rect(c, 24, 23, 183, 125, "#27556b");
  rect(c, 25, 24, 181, 123, "#edf4f2");
  const bar = c.createLinearGradient(25, 0, 205, 0);
  bar.addColorStop(0, "#18536d"); bar.addColorStop(1, "#337991");
  c.fillStyle = bar; c.fillRect(25, 24, 181, 19);
  sprite(c, route.app === "music" ? "note" : "pad", 32, 30, 1, mint);
  label(c, copy.title, 45, 33.5, 8.3, "#fff", true);

  if (route.app === "music") {
    const track = tracks[route.song];
    tape(c, track.color);
    label(c, copy.heading, 104, 68, 10, ink, true);
    label(c, copy.detail, 104, 83, 7.2);
    label(c, copy.note, 104, 96, 6, "#446271");
  } else if (route.app === "arcade") {
    label(c, copy.heading, 35, 57, 8, ink, true);
  } else {
    const done = route.app === "stars" ? route.lights === 511 : route.matched === 63;
    label(c, done ? copy.heading : route.app === "stars" ? "별을 모두 켜 보세요" : "같은 쌍을 찾아보세요", 33, 62, 7.8, ink, true);
    for (const [i, line] of (route.app === "stars" ? ["누르면 상하좌우도", "함께 바뀌어요."] : ["카드를 두 장씩", "뒤집어 보세요."]).entries())
      label(c, line, 33, 78 + 9 * i, 6.6);
    label(c, "시도  " + copy.note, 33, 103, 6.8, "#276158", true);
  }
  for (const a of areas) {
    const hot = hover === a.action && !a.disabled;
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    c.textAlign = "center";
    if (a.action === "close") {
      rect(c, a.x + 2, a.y + 2, a.w - 4, a.h - 4, hot ? "#a14337" : "#396477");
      label(c, "×", cx, cy, 10, "#fff", true);
    } else if (a.action.startsWith("tile:")) {
      const i = Number(a.action.slice(5));
      const face = route.app === "pairs" ? cardFace(route, i) : undefined;
      const lit = route.app === "stars" ? Boolean(route.lights & (1 << i)) : Boolean(face);
      rect(c, a.x, a.y, a.w, a.h, hot ? "#dd934b" : "#718c96");
      rect(c, a.x + 1, a.y + 1, a.w - 2, a.h - 2, lit ? navy : hot ? "#c9e4dc" : "#dce9e7");
      if (route.app === "stars" || face) sprite(c, face === "하트" ? "heart" : face === "달" ? "moon" : "star", cx - 5.25, cy - 4.5, 1.5, lit ? "#ffdc82" : "#8caeac");
      else label(c, "?", cx, cy, 9, "#476b75", true);
    } else if (route.app === "arcade") {
      rect(c, a.x, a.y, a.w, a.h, hot ? "#398080" : "#94b0b5");
      rect(c, a.x + 1, a.y + 1, a.w - 2, a.h - 2, hot ? "#d4eee8" : "#f9fbf2");
      sprite(c, a.action === "stars" ? "star" : "cards", cx - 8, cy - 17, 2.5, a.action === "stars" ? "#967024" : "#456c8e");
      label(c, a.label, cx, cy + 12, 7.6, ink, true);
    } else {
      const primary = a.action === "listen";
      rect(c, a.x, a.y, a.w, a.h, primary ? navy : "#9db5b8");
      rect(c, a.x + 1, a.y + 1, a.w - 2, a.h - 2, primary ? hot ? "#286875" : navy : hot ? "#d2eae3" : "#f8fbf5");
      label(c, a.label, cx, cy, 6.8, primary ? "#f6fff7" : ink, true);
    }
  }
  c.restore();
}
