import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const cache = resolve(root, ".asset-cache");
const web = resolve(root, "public/cave");

async function download(url, path) {
  await mkdir(dirname(path), { recursive: true });
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
  await writeFile(path, Buffer.from(await response.arrayBuffer()));
}

async function posterFrames() {
  await mkdir(web, { recursive: true });
  const frames = [
    ["scene/renders/01-entrance.jpg", "entrance"],
    ["scene/renders/02-passage.jpg", "passage"],
    ["scene/renders/03-reveal.jpg", "reveal"],
    [".asset-cache/entrance-mobile.jpg", "entrance-mobile"],
    [".asset-cache/reveal-mobile.jpg", "reveal-mobile"],
  ];
  await Promise.all(frames.map(async ([file, name]) => {
    const bytes = await readFile(resolve(root, file));
    await sharp(bytes).webp({ quality: 83 }).toFile(resolve(web, name + ".webp"));
  }));
}

async function sourceAssets() {
  const cdn = "https://dl.polyhaven.org/file/ph-assets";
  const model = `${cdn}/Models`;
  const textures = `${cdn}/Textures/jpg/1k/rock_face`;
  const inputs = [
    [`${textures}/rock_face_diff_1k.jpg`, "rock_Diffuse.jpg"],
    [`${textures}/rock_face_nor_gl_1k.jpg`, "rock_nor_gl.jpg"],
    [`${textures}/rock_face_arm_1k.jpg`, "rock_arm.jpg"],
    [`${model}/gltf/1k/rock_face_02/rock_face_02_1k.gltf`, "scan/rock_face_02.gltf"],
    [`${model}/gltf/8k/rock_face_02/rock_face_02.bin`, "scan/rock_face_02.bin"],
    ...["diff", "nor_gl", "arm"].map(map => {
      const file = `rock_face_02_${map}_1k.jpg`;
      return [`${model}/jpg/1k/rock_face_02/${file}`, `scan/textures/${file}`];
    }),
    [`${cdn}/HDRIs/hdr/1k/moonless_golf_1k.hdr`, "moonless_golf.hdr"],
  ];
  await Promise.all(inputs.map(([url, file]) => download(url, resolve(cache, file))));
  await Promise.all([
    ["rock_Diffuse.jpg", "rock_graded.jpg", [.46, .51, .55]],
    ["scan/textures/rock_face_02_diff_1k.jpg", "scan_graded.jpg", [.35, .4, .44]],
  ].map(([file, dest, multipliers]) => sharp(resolve(cache, file))
    .modulate({ saturation: .35 }).linear(multipliers, [0, 0, 0]).resize(1024, 1024)
    .jpeg({ quality: 88 }).toFile(resolve(cache, dest))));
}

if (process.argv[2] === "posters") await posterFrames();
else await sourceAssets();
