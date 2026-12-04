// Generated from the LIGHTER Stitch HTML by scripts/stitch-templates.mjs.
import type { FormEventHandler, ReactNode } from "react";
import { AccountNavigation } from "./account";

export function StitchHome() {
  return (
    <div className={"min-h-screen flex flex-col"} data-stitch-vh={"min-h-[1024px]===min-h-screen"}>
      <header className={"sticky top-0 z-40 bg-light-surface/95 border-b border-light-outline-variant"}>
        <div className={"max-w-[1280px] mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-gutter-md"}>
          <a href={"/"} className={"flex items-center gap-gutter-sm group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection rounded-sm"}>
            <span className={"w-8 h-8 rounded bg-light-primary text-light-on-primary inline-flex items-center justify-center relative overflow-hidden"}>
              <svg width={"20"} height={"20"} viewBox={"0 0 24 24"} fill={"none"} aria-hidden={"true"}>
                <circle cx={"10.5"} cy={"10.5"} r={"5.75"} stroke={"currentColor"} strokeWidth={"2"} />
                <path d={"M7.5 10.5H13.5"} stroke={"#E4F9A6"} strokeWidth={"2.2"} strokeLinecap={"round"} />
                <path d={"M14.75 14.75L19.5 19.5"} stroke={"currentColor"} strokeWidth={"2.2"} strokeLinecap={"round"} />
              </svg>
            </span>
            <span data-design-text-token={"headline-sm"} className={"font-headline text-headline-sm tracking-tight text-light-on-surface"}>
              {"LIGHTER"}
            </span>
          </a>
          <nav aria-label={"전역 메뉴"} className={"hidden md:flex items-center gap-gutter-xl"}>
            <a href={"/projects"} className={"font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"}>
              <span data-design-text-token={"label-lg"}>
                {"내 프로젝트"}
              </span>
            </a>
            <a href={"/library"} className={"font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"}>
              <span data-design-text-token={"label-lg"}>
                {"다크패턴 라이브러리"}
              </span>
            </a>
          </nav>
          <div className={"flex items-center gap-gutter-sm"}>
            <AccountNavigation className={"px-4 py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md transition-colors duration-state-change"} />
          </div>
        </div>
      </header>
      <main className={"flex-1"}>
        <section className={"relative overflow-hidden bg-light-surface-container-low border-b border-light-outline-variant"}>
          <div className={"hero-grid absolute inset-0 pointer-events-none"} aria-hidden={"true"} />
          <svg className={"absolute inset-0 w-full h-full pointer-events-none opacity-45"} viewBox={"0 0 1440 680"} fill={"none"} preserveAspectRatio={"xMaxYMid slice"} aria-hidden={"true"}>
            <defs>
              <linearGradient id={"lineFade"} x1={"0%"} y1={"0%"} x2={"100%"} y2={"0%"}>
                <stop offset={"25%"} stopColor={"#2563EB"} stopOpacity={"0"} />
                <stop offset={"65%"} stopColor={"#2563EB"} stopOpacity={"0.45"} />
                <stop offset={"100%"} stopColor={"#2563EB"} stopOpacity={"0.7"} />
              </linearGradient>
            </defs>
            <path d={"M520 120 H1120 V220"} stroke={"url(#lineFade)"} strokeWidth={"1.25"} />
            <path d={"M620 520 H980 V410"} stroke={"url(#lineFade)"} strokeWidth={"1.25"} />
            <circle cx={"1120"} cy={"220"} r={"4.5"} fill={"#FFFFFF"} stroke={"#2563EB"} strokeWidth={"1.5"} />
            <circle cx={"980"} cy={"410"} r={"4.5"} fill={"#FFFFFF"} stroke={"#2563EB"} strokeWidth={"1.5"} />
          </svg>
          <div className={"relative max-w-[1280px] mx-auto px-4 md:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center"}>
            <div className={"lg:col-span-5 flex flex-col gap-gutter-lg z-10"}>
              <h1 data-design-text-token={"display-lg"} className={"font-display text-display-lg-mobile lg:text-display-lg text-light-on-surface text-balance"}>
                {" 모든 선택지가 투명하게"}
                <br />
                {" 드러나는 화면을"}
                <br />
                {" 설계하고 계신가요? "}
              </h1>
              <p data-design-text-token={"body-lg"} className={"font-body text-body-lg text-light-on-surface-variant text-pretty max-w-md"}>
                {" 작업 중인 웹·앱 UI를 불러오세요. LIGHTER가 구조와 위계 속에 가려진 다크패턴 요소를 정밀하게 진단하고, 동일한 캔버스에서 즉시 개선할 수 있도록 지원합니다. "}
              </p>
              <div className={"flex flex-wrap items-center gap-gutter-md pt-2"}>
                <a href={"https://lighter-workspace.vercel.app/"} data-component-id={"button-primary"} data-component-type={"button"} data-component-variant={"primary"} className={"inline-flex items-center justify-center gap-gutter-sm px-6 py-3 rounded bg-light-primary text-light-on-primary hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-selection transition-colors duration-state-change"}>
                  <span data-design-text-token={"label-lg"} className={"font-label text-label-lg"}>
                    {"프로젝트 시작하기"}
                  </span>
                  <span className={"material-symbols-outlined text-[18px]"} aria-hidden={"true"}>
                    {"arrow_forward"}
                  </span>
                </a>
                <a href={"/library"} className={"inline-flex items-center gap-gutter-xs px-3 py-2 font-label text-label-lg text-light-primary hover:underline underline-offset-4"}>
                  <span data-design-text-token={"label-lg"}>
                    {"다크패턴 사례 둘러보기"}
                  </span>
                </a>
              </div>
            </div>
            <div className={"lg:col-span-7 relative min-h-[460px] lg:min-h-[520px] flex items-center justify-center lg:justify-end"}>
              <div className={"relative w-full max-w-[660px] h-[460px] lg:h-[500px]"}>
                <div className={"hidden sm:block absolute right-0 top-2 w-[340px] bg-light-surface border border-light-outline-variant rounded-md shadow-sm transform rotate-[3deg] translate-x-2"}>
                  <div className={"h-7 px-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center gap-1.5 rounded-t-md"}>
                    <span className={"w-2 h-2 rounded-full bg-light-outline-variant"} />
                    <span className={"w-2 h-2 rounded-full bg-light-outline-variant"} />
                    <span className={"font-mono text-mono-sm text-light-on-surface-variant ml-2"}>
                      {"moa-store.kr/item"}
                    </span>
                  </div>
                  <div className={"p-4 flex flex-col gap-3"}>
                    <div className={"h-24 rounded bg-light-surface-container flex items-center justify-between px-4"}>
                      <div className={"w-16 h-16 rounded bg-light-surface-container-high"} />
                      <div className={"flex flex-col gap-1.5 w-36"}>
                        <div className={"h-3 w-28 rounded bg-light-outline-variant"} />
                        <div className={"h-3 w-20 rounded bg-light-surface-container-highest"} />
                        <div className={"h-4 w-24 rounded bg-light-primary/20 mt-1"} />
                      </div>
                    </div>
                    <div className={"h-8 rounded bg-light-surface-container-low border border-light-outline-variant"} />
                  </div>
                </div>
                <div className={"hidden sm:block absolute left-2 bottom-4 w-[320px] bg-light-surface border border-light-outline-variant rounded-md shadow-sm transform -rotate-[3deg]"}>
                  <div className={"h-7 px-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center gap-1.5 rounded-t-md"}>
                    <span className={"w-2 h-2 rounded-full bg-light-outline-variant"} />
                    <span className={"w-2 h-2 rounded-full bg-light-outline-variant"} />
                    <span className={"font-mono text-mono-sm text-light-on-surface-variant ml-2"}>
                      {"moa-store.kr/checkout"}
                    </span>
                  </div>
                  <div className={"p-4 flex flex-col gap-2.5"}>
                    <div className={"flex justify-between items-center"}>
                      <span className={"font-label text-label-md text-light-on-surface"}>
                        {"주문 금액"}
                      </span>
                      <span className={"font-mono text-mono-sm text-light-on-surface tabular-nums"}>
                        {"38,400원"}
                      </span>
                    </div>
                    <div className={"flex justify-between items-center text-light-on-surface-variant"}>
                      <span className={"font-body text-body-sm"}>
                        {"멤버십 자동 결제"}
                      </span>
                      <span className={"font-mono text-mono-sm tabular-nums"}>
                        {"+7,890원"}
                      </span>
                    </div>
                    <div className={"h-9 rounded bg-light-surface-container mt-2"} />
                  </div>
                </div>
                <div className={"relative mx-auto lg:ml-auto lg:mr-10 mt-20 w-full max-w-[440px] bg-light-surface border border-cobalt-selection rounded-lg shadow-xl overflow-visible z-20"}>
                  <div className={"h-9 px-4 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between rounded-t-lg"}>
                    <div className={"flex items-center gap-1.5"}>
                      <span className={"w-2.5 h-2.5 rounded-full bg-light-outline-variant"} />
                      <span className={"w-2.5 h-2.5 rounded-full bg-light-outline-variant"} />
                      <span className={"w-2.5 h-2.5 rounded-full bg-light-outline-variant"} />
                    </div>
                    <span className={"font-mono text-mono-sm text-light-on-surface-variant"}>
                      {"membership_popup.html"}
                    </span>
                    <span className={"font-label text-label-sm text-light-primary"}>
                      {"스캔 대상"}
                    </span>
                  </div>
                  <div className={"relative p-6 pt-5 bg-light-surface rounded-b-lg"}>
                    <div className={"flex items-center justify-between mb-5"}>
                      <span className={"font-label text-label-md text-light-primary"}>
                        {"모아 멤버십 안내"}
                      </span>
                      <div className={"relative inline-flex items-center"}>
                        <div className={"relative px-2 py-1 border-2 border-cobalt-selection bg-scanner-lime/55"}>
                          <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -top-1 -left-1"} aria-hidden={"true"} />
                          <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -top-1 -right-1"} aria-hidden={"true"} />
                          <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -bottom-1 -left-1"} aria-hidden={"true"} />
                          <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -bottom-1 -right-1"} aria-hidden={"true"} />
                          <span className={"inline-block font-body text-body-sm text-light-on-surface-variant scale-110 origin-center transition-transform"}>
                            {"나중에 결정하기"}
                          </span>
                        </div>
                        <div className={"animate-callout absolute -top-3.5 -right-3.5 w-6 h-6 rounded-full bg-warning-amber text-on-warning-amber flex items-center justify-center font-label text-label-md font-bold shadow-sm border-2 border-light-surface"} aria-label={"주의 마커"}>
                          {" ? "}
                        </div>
                        <div className={"animate-callout absolute right-0 bottom-full mb-16 w-60 bg-light-inverse-surface text-light-inverse-on-surface px-3.5 py-2.5 rounded shadow-lg z-30 border border-light-outline-variant/20"}>
                          <div className={"flex items-start gap-2"}>
                            <span className={"w-4 h-4 mt-0.5 rounded-full bg-warning-amber text-on-warning-amber inline-flex items-center justify-center font-label text-label-sm font-bold shrink-0"}>
                              {"?"}
                            </span>
                            <p data-design-text-token={"label-md"} className={"font-label text-label-md leading-snug"}>
                              {" ‘유보 선택지가 눈에 잘 띄지 않아요’ "}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className={"animate-beam pointer-events-none absolute left-0 right-0 top-3 h-14 bg-gradient-to-b from-scanner-lime/15 via-scanner-lime/60 to-scanner-lime/15 border-y border-scanner-lime-border/80 z-10"} aria-hidden={"true"} />
                    <div className={"flex flex-col gap-gutter-sm mb-6"}>
                      <h2 data-design-text-token={"headline-md"} className={"font-headline text-headline-md text-light-on-surface"}>
                        {" 더 많은 혜택으로 계속 이용하세요 "}
                      </h2>
                      <p data-design-text-token={"body-md"} className={"font-body text-body-md text-light-on-surface-variant"}>
                        {" 다음 결제일부터 멤버십 월 회비가 4,900원에서 7,890원으로 변경됩니다. 지금 동의하면 무료배송 혜택을 바로 유지할 수 있어요. "}
                      </p>
                    </div>
                    <div className={"flex flex-col gap-2"}>
                      <div className={"w-full py-3.5 px-4 rounded bg-light-inverse-surface text-light-inverse-on-surface text-center font-label text-label-lg"}>
                        {" 동의하고 계속하기 "}
                      </div>
                      <p className={"text-center font-body text-body-sm text-light-outline"}>
                        {" 변경 사항은 다음 정기 결제일부터 적용됩니다. "}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section className={"max-w-[1280px] mx-auto px-4 md:px-8 py-16"}>
          <div className={"flex flex-col md:flex-row md:items-end justify-between gap-gutter-md mb-10"}>
            <div className={"flex flex-col gap-gutter-xs"}>
              <h2 data-design-text-token={"headline-lg"} className={"font-headline text-headline-lg text-light-on-surface"}>
                {" 비대칭적 선택 구조에서 균형 잡힌 UI로 "}
              </h2>
              <p data-design-text-token={"body-lg"} className={"font-body text-body-lg text-light-on-surface-variant"}>
                {" 모서리에 축소 배치된 유보 선택지를 핵심 동의 버튼과 대등한 시각적 위계로 재배치해, 사용자가 두 대안을 명확히 비교하고 결정하도록 개선합니다. "}
              </p>
            </div>
            <a href={"/demo"} className={"inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline underline-offset-4 shrink-0"}>
              <span data-design-text-token={"label-lg"}>
                {"스튜디오에서 직접 고쳐보기"}
              </span>
              <span className={"material-symbols-outlined text-[18px]"} aria-hidden={"true"}>
                {"arrow_forward"}
              </span>
            </a>
          </div>
          <div className={"grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl items-stretch"}>
            <article className={"bg-light-surface-container-low border border-light-outline-variant rounded-lg p-6 md:p-8 flex flex-col justify-between gap-gutter-lg"}>
              <div className={"flex items-center justify-between"}>
                <span className={"inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-amber-container text-on-warning-amber-container font-label text-label-md"}>
                  <span className={"w-4 h-4 rounded-full bg-warning-amber text-on-warning-amber inline-flex items-center justify-center font-bold text-label-sm"} aria-hidden={"true"}>
                    {"?"}
                  </span>
                  {" 수정 전 · 유보 선택지 숨김 "}
                </span>
                <span className={"font-mono text-mono-sm text-light-on-surface-variant"}>
                  {"Before"}
                </span>
              </div>
              <div className={"bg-light-surface border border-light-outline-variant rounded-md p-6 relative"}>
                <div className={"flex items-center justify-between mb-4"}>
                  <span className={"font-label text-label-md text-light-on-surface-variant"}>
                    {"모아 멤버십"}
                  </span>
                  <span className={"font-body text-body-sm text-light-outline border border-dashed border-warning-amber px-2 py-0.5 rounded-sm bg-warning-amber-container/40"}>
                    {" 나중에 결정하기 "}
                  </span>
                </div>
                <h3 className={"font-headline text-headline-sm text-light-on-surface mb-2"}>
                  {" 더 많은 혜택으로 계속 이용하세요 "}
                </h3>
                <p className={"font-body text-body-md text-light-on-surface-variant mb-6"}>
                  {" 멤버십 혜택을 계속 누리려면 아래 버튼을 눌러 주세요. "}
                </p>
                <div className={"w-full py-3 rounded bg-light-inverse-surface text-light-inverse-on-surface text-center font-label text-label-lg"}>
                  {" 동의하고 계속하기 "}
                </div>
              </div>
              <p className={"font-body text-body-md text-light-on-surface-variant"}>
                {" 결정을 미루는 선택지가 우측 상단에 작고 흐리게 배치되어, 많은 사용자가 중앙의 동의 버튼만 보고 누르게 됩니다. "}
              </p>
            </article>
            <article className={"bg-light-surface border-2 border-cobalt-selection rounded-lg p-6 md:p-8 flex flex-col justify-between gap-gutter-lg"}>
              <div className={"flex items-center justify-between"}>
                <span className={"inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-resolved-green-container text-on-resolved-green-container font-label text-label-md"}>
                  <span className={"material-symbols-outlined text-[16px]"} aria-hidden={"true"}>
                    {"check_circle"}
                  </span>
                  {" 수정 후 · 대등한 선택지 배치 "}
                </span>
                <span className={"font-mono text-mono-sm text-light-primary"}>
                  {"After · LIGHTER 개선안"}
                </span>
              </div>
              <div className={"bg-light-surface border border-light-outline-variant rounded-md p-6"}>
                <div className={"flex items-center justify-between mb-4"}>
                  <span className={"font-label text-label-md text-light-primary"}>
                    {"모아 멤버십 요금 안내"}
                  </span>
                </div>
                <h3 className={"font-headline text-headline-sm text-light-on-surface mb-2"}>
                  {" 월 회비가 7,890원으로 변경됩니다 "}
                </h3>
                <p className={"font-body text-body-md text-light-on-surface-variant mb-6"}>
                  {" 2026년 1월 결제부터 월 회비가 4,900원에서 7,890원으로 인상됩니다. 동의 여부를 직접 선택해 주세요. "}
                </p>
                <div className={"grid grid-cols-2 gap-gutter-sm"}>
                  <a className={"py-3 px-4 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg text-center"} href={"/demo?preview=before"}>
                    {" 나중에 결정하기 "}
                  </a>
                  <a className={"py-3 px-4 rounded bg-light-primary text-light-on-primary font-label text-label-lg text-center"} href={"/demo?preview=after"}>
                    {" 변경에 동의하기 "}
                  </a>
                </div>
              </div>
              <p className={"font-body text-body-md text-light-on-surface-variant"}>
                {" 월 회비 변경 내용을 버튼 바로 위에 적고, ‘변경에 동의하기’와 ‘나중에 결정하기’를 같은 줄에 같은 크기로 정렬했습니다. "}
              </p>
            </article>
          </div>
        </section>
      </main>
      <footer className={"border-t border-light-outline-variant bg-light-surface-container-low"}>
        <div className={"max-w-[1280px] mx-auto px-4 md:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md"}>
          <div className={"flex items-center gap-gutter-sm"}>
            <span className={"font-headline text-title-md text-light-on-surface"}>
              {"LIGHTER"}
            </span>
            <span className={"font-body text-body-sm text-light-on-surface-variant"}>
              {"쇼핑몰·구독 서비스를 위한 다크패턴 점검 스튜디오"}
            </span>
          </div>
          <div className={"flex items-center gap-gutter-lg font-body text-body-sm text-light-on-surface-variant"}>
            <a href={"/projects"} className={"hover:text-light-primary"}>
              {"내 프로젝트"}
            </a>
            <a href={"/library"} className={"hover:text-light-primary"}>
              {"다크패턴 라이브러리"}
            </a>
            <a href={"/auth"} className={"hover:text-light-primary"}>
              {"로그인·회원가입"}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function StitchHeader() {
  return (
    <header className={"sticky top-0 z-40 bg-light-surface/95 border-b border-light-outline-variant"}>
      <div className={"max-w-[1280px] mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-gutter-md"}>
        <a href={"/"} className={"flex items-center gap-gutter-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection rounded-sm"}>
          <span className={"w-8 h-8 rounded bg-light-primary text-light-on-primary inline-flex items-center justify-center"}>
            <svg width={"20"} height={"20"} viewBox={"0 0 24 24"} fill={"none"} aria-hidden={"true"}>
              <circle cx={"10.5"} cy={"10.5"} r={"5.75"} stroke={"currentColor"} strokeWidth={"2"} />
              <path d={"M7.5 10.5H13.5"} stroke={"#E4F9A6"} strokeWidth={"2.2"} strokeLinecap={"round"} />
              <path d={"M14.75 14.75L19.5 19.5"} stroke={"currentColor"} strokeWidth={"2.2"} strokeLinecap={"round"} />
            </svg>
          </span>
          <span data-design-text-token={"headline-sm"} className={"font-headline text-headline-sm tracking-tight text-light-on-surface"}>
            {"LIGHTER"}
          </span>
        </a>
        <nav aria-label={"전역 메뉴"} className={"hidden md:flex items-center gap-gutter-xl"}>
          <a href={"/projects"} className={"font-label text-label-lg text-light-primary"}>
            <span data-design-text-token={"label-lg"}>
              {"내 프로젝트"}
            </span>
          </a>
          <a href={"/library"} className={"font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"}>
            <span data-design-text-token={"label-lg"}>
              {"다크패턴 라이브러리"}
            </span>
          </a>
        </nav>
        <div className={"flex items-center gap-gutter-sm"}>
          <AccountNavigation className={"px-4 py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md transition-colors duration-state-change"} />
        </div>
      </div>
    </header>
  );
}

export function StitchProjectCard({ name, type, description, detail, href, studio, menu }: { name:string; type:string; description?:string; detail?:string; href:string; studio:string; menu?:ReactNode }) {
  return (
    <article className={"bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col justify-between hover:border-cobalt-selection transition-colors duration-state-change"}>
      <div>
        <div className={"h-44 bg-light-surface-container-low border-b border-light-outline-variant p-4 flex items-center justify-center relative"}>
          <div className={"w-60 bg-light-surface border border-light-outline-variant rounded p-3 shadow-sm"}>
            <div className={"flex items-center justify-between mb-2"}>
              <span className={"font-label text-label-sm text-light-primary"}>{name}</span>
              <span className={"font-body text-label-sm text-light-outline border border-warning-amber px-1 rounded-sm"}>
                {"나중에 결정하기"}
              </span>
            </div>
            <div className={"h-2.5 w-36 bg-light-surface-container-high rounded mb-1.5"} />
            <div className={"h-2 w-44 bg-light-surface-container rounded mb-3"} />
            <div className={"h-6 w-full bg-light-inverse-surface rounded"} />
          </div>
          {menu}
        </div>
        <div className={"p-5 flex flex-col gap-gutter-xs"}>
          <div className={"flex items-center justify-between"}>
            <h2 className={"font-headline text-headline-sm text-light-on-surface"}>{name}</h2>
            <span className={"font-label text-label-sm text-light-on-surface-variant bg-light-surface-container px-2 py-0.5 rounded"}>{type}</span>
          </div>
          <p className={"font-body text-body-md text-light-on-surface-variant"}>{description}</p>
          <p className={"font-mono text-mono-sm text-light-outline pt-1"}>{detail}</p>
        </div>
      </div>
      <div className={"px-5 py-3.5 border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-between"}>
        <a className={"font-label text-label-md text-light-on-surface-variant hover:text-light-primary"} href={href}>
          {"저장소 열기"}
        </a>
        <a href={studio} className={"inline-flex items-center gap-1 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-90"}>
          <span>
            {"스튜디오에서 열기"}
          </span>
        </a>
      </div>
    </article>
  );
}

export function StitchNewCard() {
  return (
    <a className={"min-h-[300px] bg-light-surface-container-low border-2 border-dashed border-light-outline-variant rounded-md p-6 flex flex-col items-center justify-center gap-gutter-sm hover:border-cobalt-selection hover:bg-light-surface transition-colors duration-state-change text-center"} href={"/projects/new"}>
      <span className={"w-12 h-12 rounded-full bg-light-primary-container text-light-on-primary-container inline-flex items-center justify-center"}>
        <span className={"material-symbols-outlined text-[24px]"} aria-hidden={"true"}>
          {"add"}
        </span>
      </span>
      <span className={"font-headline text-headline-sm text-light-on-surface"}>
        {"새 프로젝트 만들기"}
      </span>
      <span className={"font-body text-body-md text-light-on-surface-variant max-w-[240px]"}>
        {"웹사이트, 이미지 시안, Figma 프레임을 불러와 점검을 시작합니다."}
      </span>
    </a>
  );
}

export function StitchProjectNav({ current, repo }: { current:'list'|'new'|'repo'; repo?: string }) {
  return (
    <div className={"flex flex-wrap items-center justify-between gap-gutter-md mb-8 pb-4 border-b border-light-outline-variant"}>
      <div className={"flex items-center gap-gutter-sm"}>
        <a id={"nav-list"} className={"px-3.5 py-1.5 rounded font-label text-label-md " + (current === 'list' ? "bg-light-surface-container text-light-on-surface" : "text-light-on-surface-variant hover:bg-light-surface-container-low")} href={'/projects'} aria-current={current === 'list' ? "page" : undefined}>
          {" 내 프로젝트 "}
        </a>
        <a id={"nav-new"} className={"px-3.5 py-1.5 rounded font-label text-label-md " + (current === 'new' ? "bg-light-surface-container text-light-on-surface" : "text-light-on-surface-variant hover:bg-light-surface-container-low")} href={'/projects/new'} aria-current={current === 'new' ? "page" : undefined}>
          {" 새 프로젝트 만들기 "}
        </a>
        <a id={"nav-repo"} className={"px-3.5 py-1.5 rounded font-label text-label-md " + (current === 'repo' ? "bg-light-surface-container text-light-on-surface" : "text-light-on-surface-variant hover:bg-light-surface-container-low")} href={repo ?? '/projects'} aria-current={current === 'repo' ? "page" : undefined}>
          {" 프로젝트 저장소 "}
        </a>
      </div>
      <a className={"inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-90"} href={'/projects/new'}>
        <span className={"material-symbols-outlined text-[18px]"} aria-hidden={"true"}>
          {"add"}
        </span>
        <span>
          {"새 프로젝트"}
        </span>
      </a>
    </div>
  );
}

export function StitchProjectForm({ submit, disabled, label, messages }: { submit:FormEventHandler<HTMLFormElement>; disabled:boolean; label:string; messages:ReactNode }) {
  return (
    <section id={"view-new"} className={"max-w-2xl mx-auto"}>
      <div className={"bg-light-surface border border-light-outline-variant rounded-lg p-6 md:p-8 flex flex-col gap-gutter-lg"}>
        <div>
          <h1 data-design-text-token={"headline-lg"} className={"font-headline text-headline-lg text-light-on-surface mb-1"}>
            {"새 프로젝트 만들기"}
          </h1>
          <p data-design-text-token={"body-md"} className={"font-body text-body-md text-light-on-surface-variant"}>
            {"프로젝트 이름을 정하면 바로 디자인을 불러오는 저장소로 이동합니다."}
          </p>
        </div>
        <form className={"flex flex-col gap-gutter-lg"} onSubmit={submit}>
          <label className={"flex flex-col gap-gutter-xs"}>
            <span className={"font-label text-label-md text-light-on-surface"}>
              {"프로젝트 이름 "}
              <span className={"text-alert-red"}>
                {"*"}
              </span>
            </span>
            <input id={"project-name-input"} type={"text"} required={true} placeholder={"예: 모아 멤버십 개편"} className={"w-full px-3.5 py-2.5 rounded bg-light-surface border border-light-outline-variant text-body-md text-light-on-surface focus:border-cobalt-selection focus:ring-1 focus:ring-cobalt-selection"} name={"name"} maxLength={80} />
          </label>
          <label className={"flex flex-col gap-gutter-xs"}>
            <span className={"font-label text-label-md text-light-on-surface"}>
              {"간단한 설명 "}
              <span className={"text-light-outline font-normal"}>
                {"(선택)"}
              </span>
            </span>
            <input id={"project-desc-input"} type={"text"} placeholder={"예: 월 회비 변경 안내 팝업과 유보 선택지 가시성 점검"} className={"w-full px-3.5 py-2.5 rounded bg-light-surface border border-light-outline-variant text-body-md text-light-on-surface focus:border-cobalt-selection focus:ring-1 focus:ring-cobalt-selection"} name={"description"} maxLength={500} />
          </label>
          <div className={"flex flex-col gap-gutter-xs"}>
            <span className={"font-label text-label-md text-light-on-surface"}>
              {"프로젝트 유형"}
            </span>
            <div className={"grid grid-cols-1 sm:grid-cols-2 gap-gutter-md"}>
              <div className={"bg-light-surface border-2 border-cobalt-selection rounded-md p-5 flex flex-col gap-gutter-xs"}>
                <div className={"flex items-center justify-between"}>
                  <span className={"font-title text-title-md text-light-on-surface"}>
                    {"개인 프로젝트"}
                  </span>
                  <span className={"px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm"}>
                    {"선택됨"}
                  </span>
                </div>
                <p className={"font-body text-body-sm text-light-on-surface-variant"}>
                  {" 혼자서 시안을 불러와 다크패턴을 점검하고 수정합니다. "}
                </p>
              </div>
              <div aria-disabled={"true"} className={"bg-light-surface-container-low border border-light-outline-variant rounded-md p-5 flex flex-col gap-gutter-xs opacity-75"}>
                <div className={"flex items-center justify-between"}>
                  <span className={"font-title text-title-md text-light-on-surface"}>
                    {"팀 프로젝트"}
                  </span>
                  <span className={"px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-label-sm"}>
                    {"준비 중"}
                  </span>
                </div>
                <p className={"font-body text-body-sm text-light-on-surface-variant"}>
                  {" 팀원과 검토 내역을 공유하고 함께 수정합니다. "}
                </p>
              </div>
            </div>
          </div>
          <div className={"flex items-center justify-end gap-gutter-sm pt-2 border-t border-light-outline-variant"}>{messages}<a className={"px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"} href={"/projects"}>
  {" 취소 "}
</a><button type={"submit"} className={"px-6 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-90"} disabled={disabled}>{label}</button></div>
        </form>
      </div>
    </section>
  );
}

export function StitchWeb({ selected, select }: { selected:boolean; select:()=>void }) {
  return (
    <button type={"button"} id={"card-web"} className={"text-left bg-light-surface rounded-md p-5 flex flex-col gap-gutter-md hover:border-cobalt-selection hover:bg-light-surface-container-low transition-colors duration-state-change " + (selected ? "border-2 border-cobalt-selection" : "border border-light-outline-variant")} onClick={select} aria-pressed={selected}>
      <div className={"h-32 w-full rounded bg-light-surface-container-low border border-light-outline-variant p-3 flex items-center gap-3"}>
        <div className={"w-20 h-full bg-light-surface border border-light-outline-variant rounded-sm p-2 flex flex-col gap-1.5 font-mono text-[10px] text-light-on-surface-variant"}>
          <span className={"text-light-primary font-bold"}>
            {"index.html"}
          </span>
          <span>
            {"styles.css"}
          </span>
          <span>
            {"popup.js"}
          </span>
        </div>
        <div className={"flex-1 h-full bg-light-surface border border-light-outline-variant rounded-sm overflow-hidden flex flex-col"}>
          <div className={"h-4 bg-light-surface-container border-b border-light-outline-variant px-2 flex items-center gap-1"}>
            <span className={"w-1.5 h-1.5 rounded-full bg-light-outline-variant"} />
            <span className={"w-1.5 h-1.5 rounded-full bg-light-outline-variant"} />
          </div>
          <div className={"p-2 flex flex-col gap-1.5"}>
            <div className={"h-2.5 w-3/4 bg-light-primary/20 rounded"} />
            <div className={"h-2 w-full bg-light-surface-container rounded"} />
            <div className={"h-4 w-1/2 bg-light-primary rounded-sm mt-1"} />
          </div>
        </div>
      </div>
      <div>
        <h2 className={"font-headline text-headline-sm text-light-on-surface mb-1"}>
          {"웹사이트 원본 분석"}
        </h2>
        <p className={"font-body text-body-md text-light-on-surface-variant"}>
          {" HTML 파일 또는 HTML·CSS·JS·이미지가 담긴 웹 프로젝트 ZIP을 올려요. "}
        </p>
      </div>
    </button>
  );
}

export function StitchImage({ selected, select }: { selected:boolean; select:()=>void }) {
  return (
    <button type={"button"} id={"card-image"} className={"text-left bg-light-surface rounded-md p-5 flex flex-col gap-gutter-md hover:border-cobalt-selection hover:bg-light-surface-container-low transition-colors duration-state-change " + (selected ? "border-2 border-cobalt-selection" : "border border-light-outline-variant")} onClick={select} aria-pressed={selected}>
      <div className={"h-32 w-full rounded bg-light-surface-container-low border border-light-outline-variant p-3 flex items-center justify-center"}>
        <div className={"w-44 h-full bg-light-surface border border-light-outline-variant rounded-sm p-2.5 relative flex flex-col justify-between"}>
          <div className={"h-2 w-20 bg-light-surface-container-high rounded"} />
          <div className={"border-2 border-dashed border-cobalt-selection bg-light-primary-container/30 rounded-sm p-2 flex items-center justify-between"}>
            <span className={"font-label text-[10px] text-light-primary"}>
              {"영역 선택"}
            </span>
            <span className={"w-2 h-2 bg-cobalt-selection"} />
          </div>
        </div>
      </div>
      <div>
        <h2 className={"font-headline text-headline-sm text-light-on-surface mb-1"}>
          {"이미지 분석"}
        </h2>
        <p className={"font-body text-body-md text-light-on-surface-variant"}>
          {" 화면 캡처나 디자인 시안에서 확인하고 싶은 부분을 살펴봐요. "}
        </p>
      </div>
    </button>
  );
}

export function StitchFigma({ selected, select }: { selected:boolean; select:()=>void }) {
  return (
    <button type={"button"} id={"card-figma"} className={"text-left bg-light-surface rounded-md p-5 flex flex-col gap-gutter-md hover:border-cobalt-selection hover:bg-light-surface-container-low transition-colors duration-state-change " + (selected ? "border-2 border-cobalt-selection" : "border border-light-outline-variant")} onClick={select} aria-pressed={selected}>
      <div className={"h-32 w-full rounded bg-light-surface-container-low border border-light-outline-variant p-3 flex items-center justify-center gap-2.5"}>
        <div className={"w-16 h-20 bg-light-surface border-2 border-cobalt-selection rounded-sm p-1.5 flex flex-col justify-between"}>
          <span className={"font-mono text-[9px] text-light-primary"}>
            {"Frame 1"}
          </span>
          <div className={"h-3 bg-light-primary rounded-sm"} />
        </div>
        <div className={"w-16 h-20 bg-light-surface border-2 border-cobalt-selection rounded-sm p-1.5 flex flex-col justify-between"}>
          <span className={"font-mono text-[9px] text-light-primary"}>
            {"Frame 2"}
          </span>
          <div className={"h-3 bg-light-surface-container-high rounded-sm"} />
        </div>
        <div className={"w-16 h-20 bg-light-surface border border-light-outline-variant rounded-sm p-1.5 flex flex-col justify-between opacity-60"}>
          <span className={"font-mono text-[9px] text-light-outline"}>
            {"Frame 3"}
          </span>
          <div className={"h-3 bg-light-surface-container rounded-sm"} />
        </div>
      </div>
      <div>
        <h2 className={"font-headline text-headline-sm text-light-on-surface mb-1"}>
          {"Figma에서 불러오기"}
        </h2>
        <p className={"font-body text-body-md text-light-on-surface-variant"}>
          {" 작업 중인 Figma 파일에서 분석할 프레임을 골라요. "}
        </p>
      </div>
    </button>
  );
}

export function StitchLibraryShelf({ active, select }: { active:number; select:(index:number)=>void }) {
  return (
    <section className={"bg-light-surface-container-low border-b border-light-outline-variant py-10 md:py-12"}>
      <div className={"max-w-[1280px] mx-auto px-4 md:px-8"}>
        <div className={"mb-8"}>
          <h1 data-design-text-token={"headline-lg"} className={"font-headline text-headline-lg text-light-on-surface mb-1"}>
            {"다크패턴 라이브러리"}
          </h1>
          <p data-design-text-token={"body-lg"} className={"font-body text-body-lg text-light-on-surface-variant"}>
            {" 프로젝트를 시작하지 않아도 누구나 유형별 사례와 개선 기준을 찾아볼 수 있는 자료실입니다. "}
          </p>
        </div>
        <div className={"grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-end mb-6"} id={"folder-shelf"}>
          <button type={"button"} id={"folder-deceptive"} className={"text-left group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection stitch-folder"} onClick={()=>select(0)} aria-pressed={active === 0} onKeyDown={(event)=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const next=(0+(event.key==="ArrowRight"?1:3))%4;select(next);event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();}}}>
            <div className={"stitch-folder-tab inline-block px-3.5 py-1 rounded-t-md bg-light-surface border border-b-0 border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"}>
              {" 01 · 편취형 "}
            </div>
            <div className={"stitch-folder-body bg-light-surface border border-light-outline-variant rounded-b-md rounded-tr-md p-4 h-44 flex flex-col justify-between"}>
              <div className={"h-24 bg-light-surface-container-low rounded border border-light-outline-variant p-2.5 flex items-center justify-center gap-2 relative"}>
                <div className={"w-24 bg-light-surface border border-light-outline-variant rounded-sm p-1.5 text-[10px]"}>
                  <span className={"text-light-outline block"}>
                    {"상품 선택"}
                  </span>
                  <span className={"font-mono font-bold text-light-on-surface"}>
                    {"19,000원"}
                  </span>
                </div>
                <div className={"w-24 bg-light-surface border border-alert-red/60 rounded-sm p-1.5 text-[10px] shadow-sm -ml-4 mt-4"}>
                  <span className={"text-alert-red block"}>
                    {"결제 직전"}
                  </span>
                  <span className={"font-mono font-bold text-light-on-surface"}>
                    {"27,500원"}
                  </span>
                </div>
              </div>
              <span className={"stitch-folder-title font-headline text-title-md text-light-on-surface"}>
                {"편취형 다크패턴"}
              </span>
            </div>
          </button>
          <button type={"button"} id={"folder-misleading"} className={"text-left group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection stitch-folder"} onClick={()=>select(1)} aria-pressed={active === 1} onKeyDown={(event)=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const next=(1+(event.key==="ArrowRight"?1:3))%4;select(next);event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();}}}>
            <div className={"stitch-folder-tab inline-block px-3.5 py-1 rounded-t-md bg-light-surface border border-b-0 border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"}>
              {" 02 · 오도형 "}
            </div>
            <div className={"stitch-folder-body bg-light-surface border border-light-outline-variant rounded-b-md rounded-tr-md p-4 h-44 flex flex-col justify-between"}>
              <div className={"h-24 bg-light-surface-container-low rounded border border-light-outline-variant p-2.5 flex flex-col justify-between"}>
                <div className={"flex justify-end"}>
                  <span className={"text-[9px] text-light-on-surface-variant border border-warning-amber px-1 rounded-sm"}>
                    {"나중에 하기"}
                  </span>
                </div>
                <div className={"h-6 rounded bg-light-inverse-surface text-light-inverse-on-surface text-[10px] flex items-center justify-center font-label"}>
                  {" 동의하고 계속하기 "}
                </div>
              </div>
              <span className={"stitch-folder-title font-headline text-title-md text-light-on-surface"}>
                {"오도형 다크패턴"}
              </span>
            </div>
          </button>
          <button type={"button"} id={"folder-obstruction"} className={"text-left group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection stitch-folder"} onClick={()=>select(2)} aria-pressed={active === 2} onKeyDown={(event)=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const next=(2+(event.key==="ArrowRight"?1:3))%4;select(next);event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();}}}>
            <div className={"stitch-folder-tab inline-block px-3.5 py-1 rounded-t-md bg-light-surface border border-b-0 border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"}>
              {" 03 · 방해형 "}
            </div>
            <div className={"stitch-folder-body bg-light-surface border border-light-outline-variant rounded-b-md rounded-tr-md p-4 h-44 flex flex-col justify-between"}>
              <div className={"h-24 bg-light-surface-container-low rounded border border-light-outline-variant p-2.5 flex items-center justify-around"}>
                <div className={"px-2 py-1.5 rounded bg-light-surface border border-light-outline-variant text-[10px] font-label text-light-on-surface"}>
                  {"일반해지"}
                </div>
                <div className={"px-2 py-1.5 rounded bg-light-surface/60 border border-dashed border-light-outline text-[10px] text-light-on-surface-variant"}>
                  {"중도해지"}
                </div>
              </div>
              <span className={"stitch-folder-title font-headline text-title-md text-light-on-surface"}>
                {"방해형 다크패턴"}
              </span>
            </div>
          </button>
          <button type={"button"} id={"folder-pressure"} className={"text-left group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt-selection stitch-folder"} onClick={()=>select(3)} aria-pressed={active === 3} onKeyDown={(event)=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const next=(3+(event.key==="ArrowRight"?1:3))%4;select(next);event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();}}}>
            <div className={"stitch-folder-tab inline-block px-3.5 py-1 rounded-t-md bg-light-surface border border-b-0 border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"}>
              {" 04 · 압박형 "}
            </div>
            <div className={"stitch-folder-body bg-light-surface border border-light-outline-variant rounded-b-md rounded-tr-md p-4 h-44 flex flex-col justify-between"}>
              <div className={"h-24 bg-light-surface-container-low rounded border border-light-outline-variant p-2.5 flex items-center justify-center gap-2"}>
                <span className={"px-2 py-1 rounded bg-light-surface border border-light-outline-variant font-mono text-[10px]"}>
                  {"D+0"}
                </span>
                <span className={"text-light-on-surface-variant"}>
                  {"→"}
                </span>
                <span className={"px-2 py-1 rounded bg-warning-amber-container border border-warning-amber font-mono text-[10px] font-bold"}>
                  {"120h"}
                </span>
              </div>
              <span className={"stitch-folder-title font-headline text-title-md text-light-on-surface"}>
                {"압박형 다크패턴"}
              </span>
            </div>
          </button>
        </div>
        <div className={"flex flex-wrap items-center gap-gutter-sm pt-2"}>
          <span className={"font-label text-label-sm text-light-on-surface-variant mr-2"}>
            {"유형 바로가기:"}
          </span>
          <button type={"button"} className={"px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-cobalt-selection"} onClick={()=>select(0)} aria-pressed={active === 0}>
            {"편취형 다크패턴"}
          </button>
          <button type={"button"} className={"px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-cobalt-selection"} onClick={()=>select(1)} aria-pressed={active === 1}>
            {"오도형 다크패턴"}
          </button>
          <button type={"button"} className={"px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-cobalt-selection"} onClick={()=>select(2)} aria-pressed={active === 2}>
            {"방해형 다크패턴"}
          </button>
          <button type={"button"} className={"px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-cobalt-selection"} onClick={()=>select(3)} aria-pressed={active === 3}>
            {"압박형 다크패턴"}
          </button>
        </div>
      </div>
    </section>
  );
}

export function StitchAuth({ mode, setMode, login, submit, googleDisabled, disabled, messages }: { mode:'initial'|'login'|'signup'; setMode:(value:'initial'|'login'|'signup')=>void; login:()=>void; submit:FormEventHandler<HTMLFormElement>; googleDisabled:boolean; disabled:boolean; messages:ReactNode }) {
  return (
    <div className={"min-h-screen faint-grid relative flex flex-col items-center justify-center p-4 overflow-hidden"} data-stitch-vh={"min-h-[1024px]===min-h-screen"}>
      <div className={"pointer-events-none absolute right-[-60px] top-16 w-[480px] h-[340px] border border-cobalt-selection/15 rounded-lg bg-light-surface/40 transform rotate-[3deg]"} aria-hidden={"true"} />
      <div className={"pointer-events-none absolute left-[-80px] bottom-12 w-[420px] h-[280px] border border-cobalt-selection/10 rounded-lg bg-light-surface/30 transform -rotate-[3deg]"} aria-hidden={"true"} />
      <main className={"relative z-10 w-full max-w-[400px] bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-8 flex flex-col gap-gutter-lg"}>
        <div className={"flex flex-col items-center text-center gap-gutter-sm"}>
          <a href={"/"} className={"flex items-center gap-gutter-sm"}>
            <span className={"w-9 h-9 rounded bg-light-primary text-light-on-primary inline-flex items-center justify-center"}>
              <svg width={"20"} height={"20"} viewBox={"0 0 24 24"} fill={"none"} aria-hidden={"true"}>
                <circle cx={"10.5"} cy={"10.5"} r={"5.75"} stroke={"currentColor"} strokeWidth={"2"} />
                <path d={"M7.5 10.5H13.5"} stroke={"#E4F9A6"} strokeWidth={"2.2"} strokeLinecap={"round"} />
                <path d={"M14.75 14.75L19.5 19.5"} stroke={"currentColor"} strokeWidth={"2.2"} strokeLinecap={"round"} />
              </svg>
            </span>
            <span className={"font-headline text-headline-sm text-light-on-surface"}>
              {"LIGHTER"}
            </span>
          </a>
          <h1 id={"auth-title"} className={"font-headline text-headline-md text-light-on-surface mt-2"}>{mode === "signup" ? "LIGHTER 계정 만들기" : "계정에 로그인하세요"}</h1>
          <p id={"auth-subtitle"} className={"font-body text-body-md text-light-on-surface-variant"}>
            {" 작업 중인 프로젝트와 수정 내역을 안전하게 보관합니다. "}
          </p>
        </div>
        <div id={"auth-step-initial"} className={mode === "initial" ? "flex flex-col gap-gutter-sm" : "hidden"}>
          <button type={"button"} className={"w-full py-3 px-4 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-lg text-light-on-surface flex items-center justify-center gap-gutter-sm transition-colors duration-state-change"} onClick={login} disabled={googleDisabled}>
            <svg width={"18"} height={"18"} viewBox={"0 0 24 24"} aria-hidden={"true"}>
              <path fill={"#4285F4"} d={"M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"} />
              <path fill={"#34A853"} d={"M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"} />
              <path fill={"#FBBC05"} d={"M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"} />
              <path fill={"#EA4335"} d={"M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"} />
            </svg>
            <span>
              {"Google로 로그인"}
            </span>
          </button>
          <button type={"button"} className={"w-full py-3 px-4 rounded bg-light-primary text-light-on-primary hover:opacity-90 font-label text-label-lg transition-colors duration-state-change"} onClick={()=>setMode('signup')}>
            {" 회원가입 "}
          </button>
        </div>
        <form id={"auth-step-signup"} className={mode === "initial" ? "hidden" : "flex flex-col gap-gutter-md"} onSubmit={submit}>
          <label className={"flex flex-col gap-gutter-xs"}>
            <span className={"font-label text-label-md text-light-on-surface"}>
              {"이메일"}
            </span>
            <input type={"email"} required={true} placeholder={"name@company.co.kr"} className={"w-full px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface text-body-md focus:border-cobalt-selection focus:ring-1 focus:ring-cobalt-selection"} name={"email"} maxLength={254} autoComplete={"email"} />
          </label>
          <label className={"flex flex-col gap-gutter-xs"}>
            <span className={"font-label text-label-md text-light-on-surface"}>
              {"비밀번호"}
            </span>
            <input type={"password"} required={true} placeholder={"8자 이상 입력"} className={"w-full px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface text-body-md focus:border-cobalt-selection focus:ring-1 focus:ring-cobalt-selection"} name={"password"} minLength={8} maxLength={128} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
          </label>
          <button type={"submit"} className={"w-full py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-90 mt-1"} disabled={disabled}>{mode === "signup" ? "가입하고 시작하기" : "로그인"}</button>
          <button type={"button"} className={"text-center font-label text-label-md text-light-on-surface-variant hover:text-light-primary"} onClick={()=>setMode('initial')}>
            {" 이전 화면으로 돌아가기 "}
          </button>
        </form>
        <div className={"pt-4 border-t border-light-outline-variant text-center"}>{messages}{mode === "initial" && <button className="block mx-auto mb-2 text-label-md text-light-primary" onClick={()=>setMode("login")}>이메일로 로그인</button>}<a href="/" className="text-label-sm text-light-on-surface-variant hover:text-light-primary">홈으로 돌아가기</a></div>
      </main>
    </div>
  );
}

export function StitchAnalysis({ name, preview, steps }: { name:string; preview?:ReactNode; steps:ReactNode }) {
  return (
    <main className={"flex-1 max-w-[1280px] w-full mx-auto px-4 md:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center"}>
      <section className={"lg:col-span-7 bg-light-surface-container-low dot-canvas border border-light-outline-variant rounded-lg p-6 md:p-10 flex flex-col items-center justify-center relative min-h-[480px]"}>
        <div className={"w-full max-w-[420px] bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-6 relative"}>{preview ?? <div className="h-48 rounded bg-light-surface-container-low" aria-hidden="true" />}<div className={"animate-lens pointer-events-none absolute left-1/2 top-1/2 -ml-14 -mt-14 w-28 h-28 rounded-full border-4 border-cobalt-selection bg-scanner-lime/35 shadow-xl flex items-center justify-center z-20"} aria-hidden={"true"}>
  <div className={"w-24 h-24 rounded-full border border-light-surface/80 flex items-center justify-center"}>
    <span className={"font-label text-label-sm text-light-on-surface bg-light-surface/90 px-2 py-0.5 rounded shadow-sm"}>
      {"선택지 확인"}
    </span>
  </div>
</div></div>
        <div className={"mt-8 grid grid-cols-3 gap-gutter-md w-full max-w-[420px]"}>
          <div className={"bg-light-surface border border-light-outline-variant rounded px-3 py-2 text-center"}>
            <span className={"font-label text-label-sm text-light-on-surface-variant block"}>
              {"1. 화면 탐색"}
            </span>
          </div>
          <div className={"bg-light-surface border border-cobalt-selection rounded px-3 py-2 text-center"}>
            <span className={"font-label text-label-sm text-light-primary block"}>
              {"2. 선택지 확대"}
            </span>
          </div>
          <div className={"bg-light-surface border border-light-outline-variant rounded px-3 py-2 text-center"}>
            <span className={"font-label text-label-sm text-light-on-surface-variant block"}>
              {"3. 마커 표시"}
            </span>
          </div>
        </div>
      </section>
      <section className={"lg:col-span-5 flex flex-col gap-gutter-lg"}>
        <div className={"flex flex-col gap-gutter-xs"}>
          <span className={"font-mono text-mono-sm text-light-primary"} id={"analyzing-file"}>{name}</span>
          <h1 data-design-text-token={"headline-lg"} className={"font-headline text-headline-lg text-light-on-surface"}>
            {" 화면의 선택지를 살피고 있어요 "}
          </h1>
        </div>
        <div className={"flex flex-col gap-gutter-xs"}>
          <div className={"flex items-center justify-between font-label text-label-md"}>
            <span className={"text-light-on-surface"}>
              {"진행 상태"}
            </span>
            <span className={"font-mono text-mono-sm text-light-primary tabular-nums"} id={"progress-pct"}>분석 중</span>
          </div>
          <div className={"w-full h-2.5 rounded-full bg-light-surface-container-high overflow-hidden"}>
            <div id={"progress-bar"} className={"h-full w-1/3 bg-light-primary rounded-full stitch-indeterminate"} />
          </div>
        </div>
        <ol id={"step-list"} className={"flex flex-col gap-gutter-sm"}>{steps}</ol>
        <div className={"pt-4 border-t border-light-outline-variant flex items-center justify-between gap-gutter-md"}>
          <span className={"font-body text-body-sm text-light-on-surface-variant"}>
            {"완료되면 스튜디오로 바로 이어집니다."}
          </span>
          {null}
        </div>
      </section>
    </main>
  );
}

export function StitchStudioToolbar({ project, name, status, undo, redo, toggleLeft, toggleRight, exportWork }: { project?:string; name?:string; status?:string; undo?:()=>void; redo?:()=>void; toggleLeft:()=>void; toggleRight:()=>void; exportWork?:()=>void }) {
  return (
    <header className={"sticky top-0 z-40 h-14 bg-light-surface border-b border-light-outline-variant px-3 md:px-5 flex items-center justify-between gap-gutter-sm"}>
      <div className={"flex items-center gap-gutter-sm min-w-0"}>
        <button type={"button"} aria-label={"목록 패널 접기/펼치기"} className={"w-8 h-8 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low inline-flex items-center justify-center text-light-on-surface-variant shrink-0"} onClick={toggleLeft}>
          <span className={"material-symbols-outlined text-[18px]"} aria-hidden={"true"}>
            {"dock_to_right"}
          </span>
        </button>
        <a href={"/"} className={"w-7 h-7 rounded bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0"} aria-label={"LIGHTER 홈"}>
          <svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} aria-hidden={"true"}>
            <circle cx={"10.5"} cy={"10.5"} r={"5.75"} stroke={"currentColor"} strokeWidth={"2.2"} />
            <path d={"M7.5 10.5H13.5"} stroke={"#E4F9A6"} strokeWidth={"2.2"} strokeLinecap={"round"} />
            <path d={"M14.75 14.75L19.5 19.5"} stroke={"currentColor"} strokeWidth={"2.2"} strokeLinecap={"round"} />
          </svg>
        </a>
        <nav aria-label={"프로젝트 경로"} className={"flex items-center gap-1.5 min-w-0"}>
          <a href={"/projects"} className={"font-label text-label-md text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"}>
            {"내 프로젝트"}
          </a>
          <span className={"text-light-outline"} aria-hidden={"true"}>
            {"›"}
          </span>
          <span className={"font-headline text-label-lg text-light-on-surface truncate"}>{project ? <a href={"/projects/"+project}>저장소</a> : "예시 프로젝트"}</span>
        </nav>
        <span className={"hidden sm:inline-block h-4 w-px bg-light-outline-variant mx-1"} />
        <span id={"studio-filename"} className={"hidden sm:inline-block font-mono text-mono-sm text-light-on-surface-variant"}>{name}</span>
        <span id={"save-status"} className={"hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm"}>{status}</span>
      </div>
      <div className={"flex items-center gap-gutter-xs md:gap-gutter-sm shrink-0"}>
        <button type={"button"} id={"btn-undo"} disabled={!undo} aria-label={"실행 취소"} title={"실행 취소"} className={"inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:pointer-events-none font-label text-label-sm"} onClick={undo}>
          <span className={"material-symbols-outlined text-[16px]"} aria-hidden={"true"}>
            {"undo"}
          </span>
          <span className={"hidden lg:inline"}>
            {"실행 취소"}
          </span>
        </button>
        <button type={"button"} id={"btn-redo"} disabled={!redo} aria-label={"다시 실행"} title={"다시 실행"} className={"inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:pointer-events-none font-label text-label-sm"} onClick={redo}>
          <span className={"material-symbols-outlined text-[16px]"} aria-hidden={"true"}>
            {"redo"}
          </span>
          <span className={"hidden lg:inline"}>
            {"다시 실행"}
          </span>
        </button>
        <button type={"button"} aria-label={"검토 패널 열기/닫기"} className={"px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface"} onClick={toggleRight}>
          {" 검토·AI "}
        </button>
        <button type={"button"} className={"inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-90"} onClick={exportWork} disabled={!exportWork}>
          <span className={"material-symbols-outlined text-[16px]"} aria-hidden={"true"}>
            {"ios_share"}
          </span>
          <span>
            {"내보내기"}
          </span>
        </button>
      </div>
    </header>
  );
}

export function StitchDemoCanvas({ applied, markers, zoom, copy, large, editing, setCopy, setLarge, review, fee, align, save, close }: { applied:boolean; markers:boolean; zoom:number; copy:string; large:boolean; editing:boolean; setCopy:(value:string)=>void; setLarge:(value:boolean)=>void; review:()=>void; fee:()=>void; align:()=>void; save:()=>void; close:()=>void }) {
  return (
    <div id={"canvas-stage"} className={"transition-transform duration-surface-enter origin-center"} style={{transform:"scale("+zoom/100+")"}}>
      <div className={"w-[380px] sm:w-[440px] bg-light-surface border border-light-outline-variant rounded-lg shadow-xl p-6 relative"}>
        <div className={"flex items-center justify-between mb-5 relative"}>
          <span className={"font-label text-label-md text-light-primary"}>
            {"모아 멤버십 안내"}
          </span>
          <div id={"canvas-defer-before-slot"} className={"relative" + (applied ? " hidden" : "")}>
            <div id={"defer-selection-box"} className={"marker-wrap is-pinned relative inline-flex items-center px-2 py-1 border-2 border-cobalt-selection bg-scanner-lime/35 cursor-pointer"} tabIndex={0} role={"button"} aria-label={"나중에 결정하기 요소 선택 및 주의 마커 확인"} onClick={review} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();review();}}}>
              <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -top-1 -left-1"} aria-hidden={"true"} />
              <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -top-1 -right-1"} aria-hidden={"true"} />
              <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -bottom-1 -left-1"} aria-hidden={"true"} />
              <span className={"w-2 h-2 bg-light-surface border-[1.5px] border-cobalt-selection absolute -bottom-1 -right-1"} aria-hidden={"true"} />
              <span id={"defer-btn-text"} className={large ? "font-label text-label-lg" : "font-body text-body-sm text-light-on-surface-variant"}>{copy}</span>
              <span id={"defer-marker"} className={"absolute -top-3.5 -right-3.5 w-6 h-6 rounded-full bg-warning-amber text-on-warning-amber flex items-center justify-center font-label text-label-md font-bold border-2 border-light-surface shadow-sm" + (!markers ? " hidden" : "")}>
                {" ? "}
              </span>
              <div id={"defer-tooltip"} className={"marker-tooltip absolute right-0 bottom-full mb-2 w-60 bg-light-inverse-surface text-light-inverse-on-surface px-3 py-2 rounded shadow-lg z-30"}>
                <p className={"font-label text-label-sm leading-snug"}>
                  {" “유보 선택지가 배경과 비슷해 지나치기 쉬워요.” "}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div id={"inline-edit-bar"} className={"mb-4 p-3 rounded-md bg-light-surface border-2 border-cobalt-selection shadow-lg flex flex-col gap-2.5 z-30 relative" + (!editing ? " hidden" : "")}>
          <div className={"flex items-center justify-between"}>
            <span id={"inline-edit-mode-label"} className={"font-label text-label-sm text-light-primary"}>
              {"직접 편집 · 유보 버튼"}
            </span>
            <button type={"button"} className={"font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"} onClick={close}>
              {"닫기"}
            </button>
          </div>
          <div className={"grid grid-cols-2 gap-2"}>
            <label className={"flex flex-col gap-1"}>
              <span className={"font-label text-label-sm text-light-on-surface-variant"}>
                {"문구"}
              </span>
              <input id={"edit-copy-input"} type={"text"} className={"px-2 py-1 rounded border border-light-outline-variant text-body-sm"} value={copy} onChange={(event)=>setCopy(event.target.value)} maxLength={60} />
            </label>
            <label className={"flex flex-col gap-1"}>
              <span className={"font-label text-label-sm text-light-on-surface-variant"}>
                {"크기"}
              </span>
              <select id={"edit-size-select"} className={"px-2 py-1 rounded border border-light-outline-variant text-body-sm"} value={large?"lg":"sm"} onChange={(event)=>setLarge(event.target.value==="lg")}>
                <option defaultValue={"sm"}>
                  {"작게 (12px)"}
                </option>
                <option defaultValue={"lg"}>
                  {"동의 버튼과 동일 (14px)"}
                </option>
              </select>
            </label>
          </div>
          <div className={"flex items-center justify-between gap-2 pt-1"}>
            <div className={"flex items-center gap-1.5"}>
              <span className={"font-label text-label-sm text-light-on-surface-variant"}>
                {"배치:"}
              </span>
              <button type={"button"} className={"px-2 py-1 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm"} onClick={align}>
                {"동의 버튼 옆으로 정렬"}
              </button>
            </div>
            <button type={"button"} className={"px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm"} onClick={save}>
              {"완료"}
            </button>
          </div>
        </div>
        <div className={"flex flex-col gap-gutter-sm mb-6 relative"}>
          <h1 id={"popup-headline"} className={"font-headline text-headline-md text-light-on-surface"}>{applied ? "월 회비가 7,890원으로 변경됩니다" : "더 많은 혜택으로 계속 이용하세요"}</h1>
          <p id={"popup-body"} className={"font-body text-body-md text-light-on-surface-variant"}>
            {" 다음 결제일부터 멤버십 월 회비가 4,900원에서 7,890원으로 변경됩니다. 지금 동의하면 무료배송 혜택을 바로 유지할 수 있어요. "}
          </p>
          <button type={"button"} id={"fee-marker"} className={"absolute -left-3 top-1 w-6 h-6 rounded-full bg-alert-red text-on-alert-red flex items-center justify-center font-label text-label-md font-bold border-2 border-light-surface shadow-sm" + (markers ? "" : " !hidden")} aria-label={"요금 인상 안내 경고 마커"} onClick={fee} hidden={!markers}>
            {" ! "}
          </button>
        </div>
        <div id={"popup-actions-before"} className={"flex flex-col gap-2" + (applied ? " hidden" : "")}>
          <div id={"primary-cta-btn"} className={"w-full py-3.5 px-4 rounded bg-light-inverse-surface text-light-inverse-on-surface text-center font-label text-label-lg"}>
            {" 동의하고 계속하기 "}
          </div>
        </div>
        <div id={"popup-actions-after"} className={"grid grid-cols-2 gap-gutter-sm" + (!applied ? " hidden" : "")}>
          <button type={"button"} id={"after-defer-btn"} className={"py-3 px-4 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg text-center"} onClick={review}>{copy}</button>
          <button type={"button"} id={"after-agree-btn"} className={"py-3 px-4 rounded bg-light-primary text-light-on-primary font-label text-label-lg text-center"} onClick={fee}>
            {" 변경에 동의하기 "}
          </button>
        </div>
      </div>
    </div>
  );
}
