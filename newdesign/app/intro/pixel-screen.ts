import { CanvasTexture, LinearFilter, NearestFilter, SRGBColorSpace } from "three";

import { drawDesktop } from "./desktop-screen";
import type { DesktopAction, DesktopRoute } from "./desktop-apps";

const width = 232;
const ink = "#e5f8ff";
const cyan = "#66e8ff";
const rule = "#39728d";

const latin: Record<string, string> = {
  A: "0e11111f111111", B: "1e11111e11111e", D: "1e11111111111e",
  E: "1f10101e10101f", G: "0e11101711110f", H: "1111111f111111",
  I: "0e04040404040e", K: "11121418141211", L: "1010101010101f",
  N: "11191915131311", O: "0e11111111110e", P: "1e11111e101010",
  R: "1e11111e141211", T: "1f040404040404", U: "1111111111110e",
  V: "11111111110a04",
};

const hangul: Record<string, number[]> = {
  프: [0x1ff, 0x044, 0x044, 0x044, 0x1ff, 0, 0, 0x1ff, 0],
  로: [0x07e, 0x002, 0x07e, 0x040, 0x07e, 0x010, 0x010, 0x1ff, 0],
  젝: [0x1c5, 0x085, 0x08d, 0x145, 0x145, 0x005, 0x0fe, 0x002, 0x002],
  트: [0x0fe, 0x080, 0x0fc, 0x080, 0x0fe, 0, 0, 0x1ff, 0],
  시: [0x041, 0x041, 0x041, 0x0a1, 0x0a1, 0x111, 0x101, 0x001, 0x001],
  작: [0x1c4, 0x044, 0x047, 0x0a4, 0x104, 0x004, 0x0fc, 0x004, 0x004],
};

export function makePixelScreen(tall = false, onWallpaperLoaded?: () => void) {
  const height = tall ? 174 : 104;
  const buttonPixels = { width: 108, height: tall ? 26 : 20, screenWidth: width, screenHeight: height };
  const row = (value: number) => Math.round(value * height / 104);
  const videoTop = row(tall ? 27 : 29);
  const inputTop = row(70);
  const statusHeight = row(15);
  const statusMiddle = Math.round(statusHeight / 2);
  const canvas = document.createElement("canvas");
  const resolution = tall ? 3 : 1;
  canvas.width = width * resolution;
  canvas.height = height * resolution;
  const paint = canvas.getContext("2d")!;
  paint.scale(resolution, resolution);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.magFilter = NearestFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  let previous = "";
  let previousRoute: DesktopRoute = null;
  let backgroundLine = -1;
  const backgroundCanvas = document.createElement("canvas");
  backgroundCanvas.width = canvas.width;
  backgroundCanvas.height = canvas.height;
  const backgroundPaint = backgroundCanvas.getContext("2d")!;
  const background = new CanvasTexture(backgroundCanvas);
  background.colorSpace = SRGBColorSpace;
  background.flipY = false;
  background.minFilter = LinearFilter;
  background.magFilter = LinearFilter;
  background.generateMipmaps = false;
  const ghostCanvas = document.createElement("canvas");
  ghostCanvas.width = canvas.width;
  ghostCanvas.height = canvas.height;
  const ghost = new CanvasTexture(ghostCanvas);
  ghost.colorSpace = SRGBColorSpace;
  ghost.flipY = false;
  ghost.minFilter = LinearFilter;
  ghost.generateMipmaps = false;
  const wallpaper = tall ? new Image() : undefined;
  if (wallpaper) {
    wallpaper.addEventListener("load", () => {
      previous = "";
      backgroundLine = -1;
      onWallpaperLoaded?.();
    }, { once: true });
  }

  function rect(color: string, x: number, y: number, w: number, h: number) {
    paint.fillStyle = color;
    paint.fillRect(x, y, w, h);
  }

  function outline(color: string, x: number, y: number, w: number, h: number, corners = 0) {
    rect(color, x + corners, y, w - 2 * corners, 1);
    rect(color, x + corners, y + h - 1, w - 2 * corners, 1);
    rect(color, x, y + corners, 1, h - 2 * corners);
    rect(color, x + w - 1, y + corners, 1, h - 2 * corners);
  }

  function glyph(rows: number[], columns: number, x: number, y: number, color: string) {
    for (let row = 0; row < rows.length; row++) {
      for (let column = 0; column < columns; column++) {
        if (rows[row] & (1 << (columns - 1 - column))) rect(color, x + column, y + row, 1, 1);
      }
    }
  }

  function legend(value: string, x: number, y: number, color = ink) {
    for (const char of value) {
      if (latin[char]) glyph(latin[char].match(/../g)!.map((row) => parseInt(row, 16)), 5, x, y, color);
      x += 6;
    }
  }

  return {
    texture, ghost, background,
    buttonPixels,
    draw(scan: number, ready: boolean, focused: boolean, route: DesktopRoute = null, hover: DesktopAction | null = null) {
      if (wallpaper && !wallpaper.src) wallpaper.src = "/intro/bliss.webp";
      const line = Math.ceil(scan * height);
      const signature = [line, ready, focused, hover].join();
      if (signature === previous && previousRoute === route) return;
      previous = signature;
      if (tall && previousRoute?.app !== route?.app) {
        ghostCanvas.getContext("2d")!.drawImage(canvas, 0, 0);
        ghost.needsUpdate = true;
      }
      previousRoute = route;

      rect("#071222", 0, 0, width, height);
      if (line) {
        paint.save();
        paint.beginPath();
        paint.rect(0, 0, width, line);
        paint.clip();
        if (wallpaper?.naturalWidth) {
          const scale = Math.max(width / wallpaper.naturalWidth, height / wallpaper.naturalHeight);
          const w = wallpaper.naturalWidth * scale;
          const h = wallpaper.naturalHeight * scale;
          paint.drawImage(wallpaper, (width - w) / 2, (height - h) / 2, w, h);
        } else if (!tall) {
          outline(rule, 14, row(9), 204, row(86), 2);
          legend("LIGHTER", 22, row(15));
          legend("BOOT", 171, row(15), cyan);
          rect(cyan, 202, row(15) + 1, 6, 5);
          rect(rule, 14, row(25), 204, 1);

          outline(rule, 22, videoTop, 72, statusHeight);
          outline(cyan, 27, videoTop + statusMiddle - 5, 10, 7);
          rect(cyan, 30, videoTop + statusMiddle + 3, 4, 1);
          legend("VIDEO OK", 43, videoTop + statusMiddle - 4);

          outline(rule, 138, inputTop, 72, statusHeight);
          glyph([0x08, 0x14, 0x22, 0x41, 0x22, 0x14, 0x08], 7, 144, inputTop + statusMiddle - 4, cyan);
          legend("INPUT OK", 156, inputTop + statusMiddle - 4);

          rect(rule, 23, row(86), 72, 1);
          for (let x = 23; x < 95; x += 6) rect(cyan, x, row(82), 4, 2);
        }
        paint.restore();
      }

      if (tall && line !== backgroundLine) {
        backgroundPaint.drawImage(canvas, 0, 0);
        background.needsUpdate = true;
        backgroundLine = line;
      }

      if (ready && !route) {
        const { width: w, height: h } = buttonPixels;
        const x = (width - w) / 2;
        const y = (height - h) / 2;
        rect(focused ? "#174c6d" : "#102b44", x, y, w, h);
        outline(cyan, x, y, w, h, 2);
        if (focused) outline(ink, x - 2, y - 2, w + 4, h + 4, 2);
        let column = x + 12;
        for (const char of "프로젝트 시작") {
          if (hangul[char]) glyph(hangul[char], 9, column, y + Math.ceil((h - 9) / 2), ink);
          column += char === " " ? 5 : 11;
        }
        glyph([0x08, 0x0c, 0x7e, 0x7f, 0x7e, 0x0c, 0x08], 7, x + w - 20, y + Math.ceil((h - 7) / 2), cyan);
      }

      if (tall && ready) drawDesktop(paint, route, hover);
      if (!tall) for (let y = 2; y < height; y += 3) rect("#01092325", 0, y, width, 1);
      texture.needsUpdate = true;
    },
  };
}
