import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET() {
  const source = await readFile(join(process.cwd(), "node_modules/js-interpreter/lib/js-interpreter.min.js"), "utf8");
  return new Response(source, { headers: { "Content-Type": "application/javascript; charset=utf-8" } });
}
