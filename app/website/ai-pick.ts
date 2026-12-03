// AI 검토에 보낼 파일 고르기. 브라우저(스튜디오)와 평가 스크립트가 같이 씀.
export type ReviewFile = { path: string; text: string };

export const maxFiles = 60;
export const maxChars = 150_000;
const maxFileChars = 40_000;

// 화면 코드·스타일·템플릿·다국어 문구만 보낸다. 서버 코드(py 등)는 오탐이 늘어 제외(DarkScan 반복 측정 결과).
const screenCode = /\.(?:html?|css|js|mjs|jsx|ts|tsx|vue|svelte|jinja2?|j2|njk|twig|hbs|ejs|liquid)$/i;
const localeFile = /(?:^|\/)(?:locales?|lang|i18n|messages|translations)\/[^/]+\.(?:json|ya?ml|po|properties)$/i;
const skipDir = /(?:^|\/)(?:node_modules|\.git|\.next|dist|build|out|coverage|vendor|__tests__|tests?)\//i;
const skipFile = /(?:\.min\.(?:js|css)|\.map|\.d\.ts|\.(?:test|spec)\.[a-z]+)$|(?:^|\/)ANSWERS\.[a-z]+$/i;
const important = /checkout|cart|basket|pay|order|price|pricing|plan|join|signup|sign-up|register|member|subscri|cancel|unsub|account|billing|confirm|offer|결제|주문|장바구니|가입|해지|탈퇴|구독|멤버/i;

export function pickReviewFiles(files: ReviewFile[], entry?: string): { picked: ReviewFile[]; skipped: number } {
  const candidates = files.filter(({ path }) => !skipDir.test(path) && !skipFile.test(path) && (screenCode.test(path) || localeFile.test(path)));
  // 다국어 문구가 여러 언어면 한국어 하나만(없으면 영어).
  const locales = candidates.filter(({ path }) => localeFile.test(path));
  const langOf = (path: string) => path.split("/").pop()!.replace(/\.[^.]+$/, "").toLowerCase();
  const hasKo = locales.some(({ path }) => /^ko/.test(langOf(path)));
  const keepLocale = (path: string) => !localeFile.test(path) || (hasKo ? /^ko/.test(langOf(path)) : /^(?:en|ko)/.test(langOf(path)) || locales.length === 1);
  const score = ({ path }: ReviewFile) => (path === entry ? 1000 : 0) + (important.test(path) ? 100 : 0) + (localeFile.test(path) ? 50 : 0) - path.split("/").length;
  const ordered = candidates.filter(({ path }) => keepLocale(path)).sort((a, b) => score(b) - score(a) || a.path.localeCompare(b.path));
  const picked: ReviewFile[] = [];
  let total = 0;
  for (const file of ordered) {
    if (picked.length >= maxFiles) break;
    const text = file.text.length > maxFileChars ? file.text.slice(0, maxFileChars) : file.text;
    if (total + text.length > maxChars) continue;
    picked.push({ path: file.path, text });
    total += text.length;
  }
  return { picked, skipped: candidates.length - picked.length };
}
