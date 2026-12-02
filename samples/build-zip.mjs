import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";

const source = new URL("./afternoon-shop/", import.meta.url);
const output = new URL("../public/samples/", import.meta.url);
async function collect(folder, prefix) {
  const items = await readdir(folder, { withFileTypes: true });
  return (await Promise.all(items.map(async (item) => {
    const next = new URL(encodeURIComponent(item.name) + (item.isDirectory() ? "/" : ""), folder);
    const path = prefix + item.name;
    return item.isDirectory() ? collect(next, path + "/") : [[path, await readFile(next)]];
  }))).flat();
}

const entries = await collect(source, "afternoon-shop/");
await mkdir(output, { recursive: true });
await writeFile(new URL("afternoon-shop.zip", output), zipSync(Object.fromEntries(entries), { level: 0, mtime: new Date(2020, 0, 1) }));

