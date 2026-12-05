import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { libraryContent } from "./library.ts";

export async function reviewCriteria(base = ".") {
  const [source, library] = await Promise.all([
    readFile(join(base, "LIGHTER_다크패턴_판정기준표.md"), "utf8"),
    libraryContent(base),
  ]);
  const patterns = library.categories.flatMap(({ patterns }) => patterns);
  const version = source.match(/^# LIGHTER 다크패턴 판정 기준표 (v\S+)/m)?.[1];
  const entries = [...source.matchAll(/^\|([1-4]\.\d) ([^|]+) · ([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|/gm)]
    .map(([, number, category, title, required, confirmation, exception, improvement]) => {
      const pattern = patterns.find((entry) => entry.title === title);
      if (!pattern) throw new Error("판정기준표의 유형이 라이브러리에 없어요.");
      return { id: pattern.id, number, category, title, required, confirmation, exception, improvement };
    });
  if (!version || entries.length !== 13 || new Set(entries.map(({id}) => id)).size !== 13) {
    throw new Error("판정기준표의 버전과 유형을 확인해 주세요.");
  }
  const sections = [...source.matchAll(/^## (.+)\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)];
  const calibration = sections.filter(([, title]) => title === "판정 순서" || title === "첨부 시안으로 검수하는 방법")
    .map(([, title, body]) => ({ title, text:body.trim() }));
  return { version, entries, calibration };
}
