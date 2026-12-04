import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";

const output = new URL("../public/samples/", import.meta.url);
async function collect(folder, prefix) {
  const items = await readdir(folder, { withFileTypes: true });
  return (await Promise.all(items.map(async (item) => {
    const next = new URL(encodeURIComponent(item.name) + (item.isDirectory() ? "/" : ""), folder);
    const path = prefix + item.name;
    return item.isDirectory() ? collect(next, path + "/") : [[path, await readFile(next)]];
  }))).flat();
}

await mkdir(output, { recursive: true });
const name = process.argv[2] ?? "afternoon-shop";
const sources = new Map([
  ["afternoon-shop", new URL("./afternoon-shop/", import.meta.url)],
  ["moon-stationery", new URL("moon-stationery/", output)],
]);
const source = sources.get(name);
if (!source) throw new Error("Unknown sample: " + name);
const entries = await collect(source, name + "/");
const archive = zipSync(Object.fromEntries(entries), { level: 0, mtime: new Date(2020, 0, 1) });
await writeFile(new URL(name + ".zip", output), archive);

