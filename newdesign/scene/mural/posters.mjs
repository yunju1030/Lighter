import { fileURLToPath } from "node:url";
import sharp from "sharp";

const url = (file) => fileURLToPath(new URL(file, import.meta.url));
for (const [name, frame] of [["entrance", "01-entrance"], ["discovery", "04-discovery"]]) {
  await sharp(url(`./renders/${frame}.jpg`))
    .webp({ quality: 84 }).toFile(url(`../../public/mural/${name}.webp`));
  await sharp(url(`../../.asset-cache/mural/${frame}-mobile.jpg`))
    .webp({ quality: 84 }).toFile(url(`../../public/mural/${name}-mobile.webp`));
}
