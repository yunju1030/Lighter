import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type ArchiveItem = { routeId: string; name: string; group: string; definition?: string; illustration?: string };

import { categories } from "./archive-colors";
export { categories };
const paper = "#f8f6eb";
const font = '"Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';

function printedSurface(w: number, h: number, paint: (context: CanvasRenderingContext2D) => void) {
  const surface = document.createElement("canvas");
  surface.width = w;
  surface.height = h;
  const ctx = surface.getContext("2d")!;
  paint(ctx);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
}

function titleRows(name: string, width: number, ctx: CanvasRenderingContext2D) {
  if (ctx.measureText(name).width <= width) return [name];
  const words = name.split(" ");
  if (words.length > 1) {
    const rows = [words[0]];
    for (const word of words.slice(1)) {
      const row = rows.length - 1;
      if (ctx.measureText(rows[row] + " " + word).width > width) rows.push(word);
      else rows[row] += " " + word;
    }
    return rows;
  }
  return [name.slice(0, Math.ceil(name.length / 2)), name.slice(Math.ceil(name.length / 2))];
}

function frontLabel(item: ArchiveItem, accent: string) {
  const id = item.routeId.padStart(2, "0");
  return printedSurface(660, 310, (ctx) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 660, 310);
    ctx.fillStyle = accent;
    ctx.fillRect(16, 17, 8, 277);
    ctx.font = '650 28px ' + font;
    ctx.fillText(item.group, 46, 57);
    ctx.textAlign = "right";
    ctx.font = '500 25px monospace';
    ctx.fillText("L / " + id, 627, 55);
    ctx.textAlign = "left";
    ctx.fillRect(46, 76, 580, 2);
    ctx.fillStyle = "#203141";
    ctx.font = '740 76px ' + font;
    const rows = titleRows(item.name, 576, ctx);
    rows.forEach((row, i) => ctx.fillText(row, 45, (rows.length === 1 ? 185 : 154) + i * 66, 576));
    ctx.fillStyle = accent;
    ctx.font = '550 17px monospace';
    ctx.fillText("LIGHTER  /  ARCHIVE", 47, 277);
  });
}

function spineLabel(item: ArchiveItem, accent: string) {
  return printedSurface(128, 640, (ctx) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 128, 640);
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.fillRect(8, 8, 112, 48);
    ctx.fillStyle = "#fff";
    ctx.font = '600 32px monospace';
    ctx.fillText(item.routeId.padStart(2, "0"), 64, 45);
    const chars = Array.from(item.name.replace(/\s/g, ""));
    const advance = Math.min(51, 490 / chars.length);
    ctx.fillStyle = "#243344";
    ctx.font = '700 ' + Math.min(50, advance) + 'px ' + font;
    chars.forEach((ch, i) => ctx.fillText(ch, 64, 107 + i * advance));
    ctx.fillStyle = accent;
    ctx.fillRect(23, 601, 82, 4);
    ctx.fillRect(23, 611, 82, 2);
  });
}

export function dressBinder(template: THREE.Object3D, item: ArchiveItem) {
  const book = template.clone(true);
  const category = categories.find((c) => c.name === item.group) ?? categories[1];
  const tinted = new Map<THREE.Material, THREE.Material>();
  book.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial)) return;
    if (part.material.name !== "ArchivePolymer") return;
    const original = part.material;
    if (!tinted.has(original)) {
      const material = original.clone();
      material.color.set(category.polymer);
      if (material instanceof THREE.MeshPhysicalMaterial) {
        material.roughness = .32;
        material.clearcoat = .48;
        material.clearcoatRoughness = .21;
      }
      tinted.set(original, material);
    }
    part.material = tinted.get(original)!;
  });
  const addLabel = (socketName: string, width: number, height: number, material: THREE.Material) => {
    const socket = book.getObjectByName(socketName);
    if (!socket) throw new Error("Binder label missing: " + socketName);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    plane.position.z = .0018;
    socket.add(plane);
  };
  addLabel("FrontLabel", .99, .465, frontLabel(item, category.ink));
  addLabel("SpineLabel", .175, .923, spineLabel(item, category.ink));
  return book;
}

export function printedCase(item: ArchiveItem, image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  canvas.height = 1092;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fbfaf4";
  ctx.fillRect(0, 0, 840, 1092);
  ctx.fillStyle = categories.find(c => c.name === item.group)?.ink ?? "#30567a";
  ctx.font = "650 29px " + font;
  ctx.fillText(item.group + "  /  사례 기록", 48, 62);
  ctx.textAlign = "right";
  ctx.font = "500 27px monospace";
  ctx.fillText("L / " + item.routeId.padStart(2, "0"), 792, 62);
  ctx.textAlign = "left";
  ctx.fillRect(48, 83, 744, 3);
  ctx.fillStyle = "#223240";
  ctx.font = "720 56px " + font;
  const lines = titleRows(item.name, 736, ctx);
  lines.forEach((line, i) => ctx.fillText(line, 47, 171 + i * 64, 744));
  const start = 226 + 64 * (lines.length - 1);
  const maxHeight = 775 - start;
  const scale = Math.min(744 / image.width, maxHeight / image.height);
  const w = image.width * scale, h = image.height * scale;
  const imageY = start + (maxHeight - h) * .5;
  ctx.drawImage(image, (840 - w) / 2, imageY, w, h);
  ctx.fillStyle = "#b8c5ca";
  ctx.fillRect(48, 802, 744, 2);
  ctx.font = "470 33px " + font;
  ctx.fillStyle = "#354652";
  const words = (item.definition ?? "").split(/\s+/);
  let row = "", y = 865;
  for (const word of words) {
    const next = row ? row + " " + word : word;
    if (row && ctx.measureText(next).width > 735) {
      ctx.fillText(row, 48, y, 744);
      y += 47;
      row = word;
    } else row = next;
  }
  if (row) ctx.fillText(row, 48, y, 744);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function writingDesk() {
  const geometry = new RoundedBoxGeometry(6.1, .145, 3.65, 4, .045);
  const top = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xe3eaeb, roughness: .49, metalness: .07,
  }));
  top.castShadow = top.receiveShadow = true;
  return top;
}

export const cabinetX = 6.20;
export const cabinetZ = -.70;
export const bays = [
  { x: -1.38, y: 1.96, width: 2.26 },
  { x: 1.10, y: 1.96, width: 2.70 },
  { x: -1.38, y: .22, width: 2.26 },
  { x: 1.10, y: .22, width: 2.70 },
];

export function buildCabinet() {
  const cabinet = new THREE.Group();
  cabinet.position.set(cabinetX, 0, cabinetZ);
  const enamel = new THREE.MeshStandardMaterial({ color: 0xc4d6dc, roughness: .43, metalness: .20 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xdce7e9, roughness: .36, metalness: .20 });
  const inner = new THREE.MeshStandardMaterial({ color: 0xb8cbd3, roughness: .63, metalness: .05 });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
    const geometry = new RoundedBoxGeometry(w, h, d, 2, .023);
    const block = new THREE.Mesh(geometry, material);
    block.position.set(x, y, z);
    block.castShadow = block.receiveShadow = true;
    cabinet.add(block);
  };
  box(-.03, .07, -.08, 4.94, .14, 1.28, enamel);
  box(-.03, 1.87, -.645, 5.12, 3.5, .065, inner);
  for (const x of [-2.55, -.25, 2.47]) box(x, 1.88, .01, .065, 3.53, 1.47, enamel);
  for (const y of [.16, 1.90]) {
    box(-.04, y, 0, 5.10, .12, 1.54, enamel);
    box(-.04, y - .005, .759, 5.1, .15, .055, trim);
  }
  box(-.04, 3.62, -.60, 5.10, .075, .13, trim);
  bays.forEach((bay, i) => {
    const category = categories[i];
    const material = printedSurface(488, 88, (ctx) => {
      ctx.fillStyle = "#f3f6f5";
      ctx.fillRect(0, 0, 488, 88);
      ctx.fillStyle = category.ink;
      ctx.fillRect(12, 11, 10, 65);
      ctx.font = '650 54px ' + font;
      ctx.fillText(category.name, 47, 63);
    });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(.68, .126), material);
    label.position.set(bay.x - bay.width / 2 + .48, bay.y - .061, .790);
    cabinet.add(label);
  });
  return cabinet;
}

export function contactTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(49,67,83,.68)");
  gradient.addColorStop(.28, "rgba(55,76,92,.49)");
  gradient.addColorStop(.70, "rgba(70,92,105,.14)");
  gradient.addColorStop(1, "rgba(70,92,105,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
