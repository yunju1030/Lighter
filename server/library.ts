import { join } from "node:path";
import { readFile } from "node:fs/promises";

export type Pattern = { id: string; title: string; question: string; body: string };
export type Category = { name: string; patterns: Pattern[] };

export async function libraryContent(base = ".") {
  const source = (await readFile(join(base, "Lighter-library.md"), "utf8")).replace(/\r\n/g, "\n");
  const sections = [...source.matchAll(/^## (.+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)];
  const categories: Category[] = sections.filter((section) => section[1].endsWith("형")).map(([, name, content]) => ({
    name,
    patterns: [...content.matchAll(/^### (\d+)\. (.+?) · (.+)\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)].map(
      ([, id, title, question, body]) => ({ id, title, question, body: body.trim() }),
    ),
  }));
  return { categories, guide: sections.find((section) => section[1] === "카드 사용법")?.[2].trim() ?? "" };
}
