export const desktopGlassMedia = "(min-width: 800px) and (hover: hover) and (pointer: fine)";

export const tracks = [
  { title: "Sweden", artist: "C418", album: "Minecraft · Volume Alpha", color: "#bce7a7", url: "https://c418.bandcamp.com/track/sweden" },
  { title: "First Steps", artist: "Lena Raine", album: "Celeste", color: "#e9b6db", url: "https://radicaldreamland.bandcamp.com/track/first-steps" },
  { title: "Home", artist: "Disasterpeace", album: "FEZ", color: "#f6ca98", url: "https://disasterpeace.bandcamp.com/track/home" },
  { title: "A Walk", artist: "Tycho", album: "Dive", color: "#a8e3e5", url: "https://tycho.bandcamp.com/track/a-walk" },
] as const;

export const appNames = { music: "오늘의 노래", arcade: "오락실", stars: "별 켜기", pairs: "짝 맞추기" };
const tokens = ["별", "달", "하트"];
export type DesktopRoute = null | { app: "music"; song: number } | { app: "arcade" }
  | { app: "stars"; lights: number; turns: number; inArcade: boolean }
  | { app: "pairs"; cards: number[]; first: number | null; second: number | null; matched: number; turns: number };
export type DesktopAction = "start" | keyof typeof appNames | "close" | "back" | "listen" | "next" | "again" | `tile:${number}`;
type Area = { action: DesktopAction; x: number; y: number; w: number; h: number; label: string; disabled?: boolean };
const area = (action: DesktopAction, x: number, y: number, w: number, h: number, label: string): Area =>
  ({ action, x, y, w, h, label });

export function localDay(date: Date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

function switchLights(lights: number, tile: number) {
  for (let i = 0; i < 9; i++) {
    if (Math.abs(i % 3 - tile % 3) + Math.abs(Math.floor(i / 3) - Math.floor(tile / 3)) <= 1) lights ^= 1 << i;
  }
  return lights;
}

function shuffle<T>(items: T[], random: () => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function newGame(app: "stars" | "pairs", inArcade: boolean, random = Math.random): DesktopRoute {
  if (app === "pairs") return {
    app, cards: shuffle([0, 1, 2, 0, 1, 2], random), first: null, second: null, matched: 0, turns: 0,
  };
  const switches = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], random).slice(0, 3);
  return { app, lights: switches.reduce(switchLights, 511), turns: 0, inArcade };
}

export function playTile(route: DesktopRoute, tile: number): DesktopRoute {
  if (!Number.isInteger(tile) || tile < 0) return route;
  if (route?.app === "stars" && tile < 9 && route.lights !== 511)
    return { ...route, lights: switchLights(route.lights, tile), turns: route.turns + 1 };
  if (route?.app !== "pairs" || tile >= 6 || route.second !== null || route.first === tile || (route.matched & (1 << tile))) return route;
  if (route.first === null) return { ...route, first: tile };
  const turns = route.turns + 1;
  if (route.cards[route.first] === route.cards[tile])
    return { ...route, turns, matched: route.matched | (1 << route.first) | (1 << tile), first: null };
  return { ...route, turns, second: tile };
}

export function desktopCopy(route: DesktopRoute) {
  switch (route?.app) {
    case "music": {
      const track = tracks[route.song];
      return { title: appNames.music, heading: track.title, detail: track.artist, note: track.album };
    }
    case "arcade": return { title: appNames.arcade, heading: "게임을 골라 주세요", detail: "", note: "" };
    case "stars": return { title: appNames.stars, heading: route.lights === 511 ? "별이 모두 켜졌어요!" : "아홉 개의 별을 켜 보세요",
      detail: "누르면 상하좌우도 함께 바뀌어요.", note: `${route.turns}회` };
    case "pairs": return { title: appNames.pairs, heading: route.matched === 63 ? "세 쌍을 모두 찾았어요!" : "같은 그림을 찾아보세요",
      detail: "카드를 두 장씩 뒤집어 보세요.", note: `${route.turns}회` };
    default: return { title: "CRT 바탕화면", heading: "", detail: "", note: "" };
  }
}

export function cardFace(route: Extract<DesktopRoute, { app: "pairs" }>, i: number) {
  return route.first === i || route.second === i || (route.matched & (1 << i)) ? tokens[route.cards[i]] : undefined;
}

export function desktopAreas(route: DesktopRoute): Area[] {
  if (!route) return [
    area("start", 62, 74, 108, 26, "프로젝트 시작"),
    area("music", 14, 14, 44, 32, appNames.music),
    area("arcade", 14, 51, 44, 32, appNames.arcade),
    area("stars", 14, 88, 44, 32, appNames.stars),
  ];
  const controls = [area("close", 186, 26, 18, 15, "창 닫기")];
  if (route.app === "music") return [...controls, area("listen", 35, 117, 98, 18, "Bandcamp에서 듣기 ↗"), area("next", 138, 117, 59, 18, "다른 곡 →")];
  if (route.app === "arcade") return [...controls, area("stars", 35, 72, 77, 55, appNames.stars), area("pairs", 120, 72, 77, 55, appNames.pairs)];
  if (route.app === "pairs" || route.inArcade) controls.push(area("back", 34, 118, 48, 16, "← 오락실"));
  const isStars = route.app === "stars";
  for (let i = 0; i < (isStars ? 9 : 6); i++) {
    const face = !isStars && cardFace(route, i);
    const disabled = isStars ? route.lights === 511 : Boolean(route.matched & (1 << i)) || route.second !== null || route.first === i;
    controls.push({ ...area(`tile:${i}`, 128 + (i % 3) * 23, (isStars ? 55 : 63) + Math.floor(i / 3) * 24, 21, 22,
      isStars ? `${i + 1}번 별 · ${route.lights & (1 << i) ? "켜짐" : "꺼짐"}` : `${i + 1}번 카드 · ${face || "뒷면"}`), disabled });
  }
  controls.push(area("again", 144, 131, 52, 13, "새 판"));
  return controls;
}
