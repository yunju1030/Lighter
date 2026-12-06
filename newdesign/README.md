# Lighter · M7

출시 전 웹 프로젝트의 화면과 동선을 검토하는 독립 프로토타입입니다. 정적 사이트 ZIP을 브라우저에 가져와 실제 페이지를 캔버스에 펼칩니다.

```sh
npm ci
npm run dev
```

개발 서버 기본 주소는 <http://localhost:3000>입니다. Node.js 24에서 검증했습니다. 프로젝트가 허용하는 Node.js 범위는 ESLint 요구 사항까지 반영한 `package.json`의 `engines`를 따릅니다.

```sh
npm run lint
npm run typecheck
npm run build
npm run start
```

### 프로젝트 가져오기

- 시작 화면에서 ZIP 파일을 선택하거나 끌어 놓습니다. **샘플 열기**도 [번들 ZIP](public/samples/studio-pass.zip)을 같은 흐름으로 엽니다.
- 루트의 `index.html` 또는 유일한 HTML 페이지를 바로 엽니다. 시작 페이지가 모호할 때만 선택지가 표시됩니다.
- 제한은 ZIP 20 MiB, 압축 해제 80 MiB, 항목 1,000개입니다. ZIP 무결성, 중복 경로, 경로 이탈과 심볼릭 링크를 검사합니다.
- 개인·팀 모드를 선택하면 로그인하거나 게스트로 시작할 수 있습니다. 로그인한 개인 프로젝트의 파일, 수정 이력과 캔버스 보기는 계정에 저장됩니다. 다른 브라우저에서도 같은 계정의 **최근 프로젝트**에서 이어서 열 수 있습니다.
- 게스트의 개인 프로젝트는 해당 브라우저의 IndexedDB에 저장됩니다. 로그인 후 **이 브라우저의 게스트 프로젝트 가져오기**에서 계정에 복사할 프로젝트를 직접 선택할 수 있습니다.
- 새 프로젝트는 발견한 흐름 요약에서 시작합니다. 흐름이나 전체 페이지를 선택하면 캔버스가 열립니다. 재방문하면 마지막 보기와 열린 프레임, 마지막으로 선택한 페이지, 저장된 프레임 위치와 캔버스 뷰포트가 복원됩니다. 저장된 위치가 없는 프레임은 열린 순서대로 기본 배치에 놓입니다. 왼쪽 페이지나 미리보기 내부 링크에서 페이지를 열면 기존 프레임을 그대로 두고 해당 화면을 선택합니다.
- 프레임 헤더를 드래그해 배치합니다. 두 페이지를 모두 열면 실제 HTML 링크에서 확인한 방향으로 연결선이 표시됩니다. **전체 보기**는 열린 프레임을 맞추고 **선택 화면 맞춤**은 선택한 페이지를 중심으로 확대합니다. 모달은 해당 미리보기에서 직접 조작합니다.

### 요소 선택

- 동작 모드에서는 미리보기를 조작합니다. 선택 모드에서는 버튼·링크·라벨·문단 등의 텍스트 요소를 클릭하거나, Tab으로 포커스한 뒤 Enter 또는 Space를 눌러 카드를 엽니다. 선택 모드에서는 원래 클릭 동작이 실행되지 않습니다.
- 고정 카드는 선택 요소의 위치를 따라가며, 화면 밖으로 완전히 벗어나면 잠시 숨습니다. 닫기 버튼, Esc, 바깥 클릭으로 닫을 수 있습니다.
- HTML 파서가 렌더링된 요소를 단일 리터럴 텍스트 노드에 직접 연결할 수 있을 때 작업 파일 버전과 줄·열을 기록합니다. 같은 문구가 반복돼도 각 노드의 오프셋을 구분합니다. 복합 마크업 등 위치가 불확실한 경우 소스 위치 미확인으로 표시합니다. 소스 위치 기록은 편집 가능 여부를 뜻하지 않습니다.

### 문구 제안과 전후 비교

- 요소 카드에서 요청할 때만 서버가 설정된 AI 제공자를 호출합니다. 선택 문구, 짧은 주변 문맥, 사용자 요청과 필요한 수정안만 보냅니다. ZIP, 파일 본문, 소스 오프셋은 전송하지 않습니다.
- 직접 다듬은 문구도 같은 프레임에서 전후 비교할 수 있습니다. 기준 파일 버전과 원문을 확인한 뒤, 열린 프레임에서 선택 요소의 텍스트만 임시로 바꿉니다. 비교할 때 열린 모달이 유지되고 원본과 작업 사본은 그대로 유지됩니다. 동선 요청은 방향만 표시합니다.

### 작업 사본 적용 · 되돌리기 · ZIP

- 수정안을 확인하고 **작업 사본에 적용**을 누릅니다. 대상과 기준 버전, 원문을 재검증하고 해당 범위에만 일반 텍스트를 삽입합니다. 기준이 달라졌으면 현재 미리보기에서 요소를 다시 선택합니다.
- 작업 사본과 수정 이력을 함께 저장합니다. **되돌리기**는 새로고침 후에도 가장 최근의 미취소 변경 한 건을 복원합니다. 원본 버전은 가져온 상태로 보존됩니다.
- **수정본 ZIP 받기**는 저장된 작업 사본의 현재 파일 바이트와 원래 ZIP 경로를 사용합니다. 아직 승인하지 않은 수정안이나 미리보기 전용 코드는 포함하지 않습니다. 수정본도 동일한 ZIP 형식과 용량 제한을 따릅니다.

### 미리보기 지원 범위

위치가 확인된 로컬 CSS·이미지·폰트를 미리보기에 포함합니다. 일반 HTML 컨트롤이 작동하며, JS-Interpreter에서 페이지 쿼리, 클릭·변경 이벤트, `dialog.showModal()` 등 제한된 ES5 동작을 지원합니다. ES 모듈, 최신 문법, 프레임워크 빌드, 백엔드, 사용자 정의 웹 컴포넌트와 전체 DOM API는 이번 범위 밖입니다.

미리보기는 동일 출처 권한이 없는 sandbox iframe 내에서 실행됩니다. 업로드 스크립트는 제한된 인터프리터에서 실행하며, CSP와 HTML 변환으로 외부 요청·폼 제출·팝업·최상위 이동을 차단합니다. 설정·인증 파일은 미리보기 리소스에서 제외합니다. 게스트의 개인 프로젝트 원본은 브라우저에 보관합니다. 로그인한 개인 프로젝트는 파일을 나눠 계정 전용 저장소에 전송하고, 모든 조각의 저장이 끝나면 최근 프로젝트에 표시합니다.

### 기술과 호환성

| 기술 | 선택과 확인 |
| --- | --- |
| Next.js 16.5.0 · React 19.3.1 | App Router 기반, Next.js 공식 설치 가이드와 npm의 React peer 범위 확인. [Next.js 설치 문서](https://nextjs.org/docs/app/getting-started/installation) |
| TypeScript 6.0.3 · ESLint 10.16.0 | TypeScript-ESLint가 지원하는 TypeScript 범위를 적용했습니다. ESLint 9까지만 지원하는 플러그인을 포함한 전체 Next.js 프리셋 대신, 공식 Next.js Core Web Vitals 플러그인과 React Hooks·TypeScript 규칙을 직접 구성했습니다. [Next.js ESLint 문서](https://nextjs.org/docs/app/api-reference/config/eslint), [typescript-eslint 지원 버전](https://typescript-eslint.io/users/dependency-versions/) |
| React Flow 13.0.3 | 프레임, 연결선, 선택, 이동, 배율 및 미니맵. [v13 가이드](https://reactflow.dev/learn/troubleshooting/migrate-to-v13) |
| Floating UI 0.27.20 | 선택 요소의 프레임 내 좌표를 가상 기준점으로 사용해 카드를 배치합니다. [Floating UI React](https://floating-ui.com/docs/react) |
| react-resizable-panels 4.27.0 | 구분선과 패널 레이아웃을 담당합니다. [라이브러리 공식 문서](https://github.com/bvaughn/react-resizable-panels) |

`npm ci`의 기준은 `package-lock.json`입니다. 코드 비교와 편집 도구는 실제 변경 검토 화면을 만드는 시점에 선택합니다.

### 디자인 체계

[Intent Audit](https://intent-audit.vercel.app/)의 탐색–캔버스–검토 배치를 참고했습니다. Lighter는 흰색 작업 패널과 밝은 회색 캔버스에서 검토 대상 사이트의 스타일을 보존합니다. 디자인 토큰은 [globals.css](app/globals.css)에 있습니다.

| 역할 | 규칙 |
| --- | --- |
| 타이포그래피 | 시스템 글꼴과 한글 폴백. 제목 20–28px, 탐색·검토 14–16px, 보조 정보 12–13px. 파일 경로에는 모노스페이스 적용 |
| 간격 · 경계 | 4px 기준으로 8·12·16·20·24px 사용. 1px 중성 경계와 표면 명도로 패널과 캔버스를 구분 |
| 브랜드 · 위험 | 라벤더는 선택, 포커스, 브랜드에 사용. 앰버는 주의, 로즈는 높은 위험에 사용하며 위험도 텍스트와 함께 제공 |
| 포커스 · 모션 | 키보드 포커스에 2px 외곽선. 표면·경계·텍스트 전환은 140ms, 모션 감소 설정에서 전환 제거 |

### 데이터 계약과 이후 연결

모델은 [lib/domain.ts](lib/domain.ts), 교체 가능한 서비스 계약은 [lib/services.ts](lib/services.ts)에 있습니다. [샘플 로더](lib/server/studio-pass.ts)는 다음 관계를 실제 샘플 파일에 연결합니다.

- `Project`가 파일·버전, 페이지·화면, 이동 연결, 요소, 후보와 이력을 소유합니다. `Page.entryFileId`는 정적 HTML 파일을 가리킵니다. 한 페이지에서 기본·모달 등 여러 `Screen`이 나올 수 있습니다.
- `Transition`은 출발 및 도착 화면과 이동을 일으키는 요소를 참조합니다. 캔버스의 프레임 이동은 레이아웃 좌표에만 영향을 줍니다.
- `SourceFile`은 원본 버전과 현재 작업 버전을 각각 참조합니다. 처음에는 두 참조가 동일하며 수정 시 작업 참조만 새 불변 `FileVersion`으로 이동합니다. 부모 버전과 `bytesRef`로 정확한 버전의 바이트를 찾습니다.
- `Finding → TargetElement → SourceLocation`을 따라 화면, CSS 선택자, 파일·버전과 문구 범위를 확인합니다. 범위는 디코딩한 소스의 UTF-16 코드 단위이며 시작은 포함, 끝은 제외합니다. 줄과 열은 1부터 시작합니다.
- `Selection`은 화면 탐색에만 쓰는 UI 상태입니다. `CopyProposal`은 제안 생성 당시의 프로젝트, 후보, 요소, 화면, 기준 버전과 이전·이후 문구를 고정합니다. `ProposalState`는 별도의 검토·만료·적용 수명 주기를 갖습니다. 선택을 바꿔도 제안 대상은 이동하지 않습니다.
- 적용과 되돌리기는 [project-edits.ts](lib/project-edits.ts)에서 파일 버전과 이력을 함께 갱신합니다. 비교와 적용은 [source-copy.ts](lib/source-copy.ts)의 문구 범위 검증과 HTML 인코딩을 공유합니다. 되돌린 파일도 새 작업 버전을 받으므로 이전 제안을 다시 승인할 수 없습니다.
- `ProjectInspector`, `CopyAssistant`, `ProjectRuntime`은 버전이 고정된 `WorkspaceSnapshot`을 받는 별도 인터페이스입니다. 실행 계약은 화면과 파일 버전 집합을 받습니다. 첫 실행 어댑터는 정적 HTML·CSS·JS와 상대 경로 에셋을 지원하고, 업로드한 JS는 앱의 인증이나 저장소에 접근할 수 없는 격리 환경에서 실행하도록 설계합니다.

### 서버 설정과 검사 범위

[.env.example](.env.example)을 참고해 프로젝트 루트의 `.env.local`에 설정합니다. `LIGHTER_AI_PROVIDER`를 생략하거나 `openai`로 두면 기존 OpenAI Responses API를 사용합니다. 키는 `LIGHTER_AI_API_KEY` 또는 `OPENAI_API_KEY`, 모델은 `LIGHTER_AI_MODEL`이며 기본값은 `gpt-4.1-mini`입니다.

DeepSeek Chat Completions를 사용하려면 아래 설정에 서버용 키를 입력합니다. 지원 모델은 `deepseek-flash`와 `deepseek-v4-pro`입니다. [DeepSeek Chat Completions 공식 문서](https://api-docs.deepseek.com/api/create-chat-completion/)

```dotenv
LIGHTER_AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-flash
```

환경변수를 바꾸면 실행 중인 서버를 종료하고 다시 실행합니다. 개발 서버는 `npm run dev`, 3147의 프로덕션 확인 서버는 `npm run start -- --hostname 127.0.0.1 --port 3147`을 사용합니다. 코드 변경을 프로덕션 모드로 확인할 때는 기존 프로덕션 서버를 종료한 뒤 `npm run build`를 실행하고 새로 시작합니다.

검사 API는 미연결 상태와 빈 항목을 반환합니다. 문구 적용 범위는 소스 위치가 확인된 정적 HTML 텍스트입니다.

### M3 SQLite 근거 DB

서버 전용 근거 DB는 현재 프로젝트의 Node 지원 범위를 유지하기 위해 `better-sqlite3` 12.11.1을 사용합니다. 기본 DB 경로는 `.lighter/evidence.sqlite`입니다. 다른 파일을 쓰려면 서버 환경변수 `LIGHTER_EVIDENCE_DB_PATH`에 절대 경로나 프로젝트 루트 기준 경로를 설정합니다. CLI도 Next.js와 같은 환경설정 파일을 읽습니다.

```sh
# 빈 DB 초기화와 번들 seed 적재
npm run evidence:seed

# 갱신할 JSON을 지정하여 기본키 기준으로 추가·갱신
npm run evidence:seed -- /absolute/path/lighter-m3-db-tables.json

# 규칙·키워드 검색
npm run evidence:search -- --query '구독 해지' --limit 5
npm run evidence:search -- --rule cancel_friction
npm run evidence:search -- --rule cancel_discoverability

# 임시 DB에서 재적재·외래키 롤백·검색 검증
npm run evidence:test
```

적재 명령은 [초기 JSON](data/lighter-m3-db-tables.json)의 `tables`와 `contract.primary_keys`를 검사하고, [스키마](lib/server/evidence-schema.sql)와 데이터를 한 트랜잭션에서 적용합니다. 같은 seed의 변경 없는 행은 다시 쓰지 않으며, 기존 DB에서 갱신 JSON에 빠진 행은 보존합니다. 외래키가 잘못되면 전체 적재를 롤백합니다. `rag_embeddings`에는 초기 데이터를 넣지 않습니다.

서버 내부에서 [`searchEvidence({ query, ruleIds?, limit? })`](lib/server/evidence.mjs)를 호출합니다. `ruleIds`를 주면 해당 규칙으로 좁히며, 규칙 ID만 조회할 때는 `query: ""`를 사용합니다. 키워드는 하나 이상 일치하는 규칙을 찾고 일치 개수로 정렬합니다. 조회는 읽기 전용 연결을 사용하며 초기화는 명시적인 적재 명령에서 수행합니다. 검색 가능한 요약 출처의 유형, 원문 URL과 조문·페이지 위치, 사례별 검증 메모를 함께 반환합니다. 원문 수집 대기 상태의 자료는 근거에서 제외합니다. 기존 검사 상태 API는 그대로 사용합니다.

### 검사 도구 입력

브라우저에서 [`prepareInspectionInput(projectId, { index }, account)`](lib/inspection-input.ts)를 호출해 지정 흐름과 관련 소스 발췌를 읽습니다. 게스트는 계정 인수를 생략합니다. `{ name }`으로 저장된 이름을 정확히 지정할 수도 있습니다. 발췌에는 파일명, 원본 버전, 줄 번호가 포함됩니다. 이미 가져온 스냅샷이 있다면 `buildInspectionInput(record, selector)`로 같은 입력을 구성할 수 있습니다.

서버의 [읽기 전용 검사 도구](lib/server/inspection-tools.ts)는 이 입력에서 `getInspectionJourney(input)`으로 단계·이동·분기를, `readInspectionSource(input, connectionId)`로 연결에 등록된 코드 조각을 조회합니다. `searchEvidence({ query, ruleIds?, limit? })`는 기존 SQLite 검색을 사용합니다. 동선 데이터에는 코드 확인 상태와 별개로 브라우저 재현 기록 상태를 반환합니다. 현재 분석 결과에는 재현 기록이 저장되어 있지 않습니다.

### 검토 수정안 변경 이력

Neon SQL Editor에서 `lib/server/review-history-schema.sql`을 실행하고, 기존 `.env`의 서버 전용 `DATABASE_URL`에 Neon Postgres 접속 문자열을 설정한 뒤 Lighter를 다시 실행합니다. 개인 작업판의 검토 이력 API는 작업자 필드를 비워 둡니다.

작업본과 전송 대기 이력은 함께 저장합니다. 별도의 검토 이력 API에는 파일 경로, 이전·새 버전 ID, 작업 유형 등의 메타데이터를 전송합니다. Neon 연결이 실패한 경우 작업판의 ‘이력만 다시 기록’은 작업본을 바꾸지 않고 같은 작업 ID로 이력을 재전송합니다.

### 팀 프로젝트 시작과 참여

Neon SQL Editor에서 `lib/server/team-schema.sql`을 실행합니다. 팀 조회와 이력 기록은 기존 서버 전용 `DATABASE_URL`을 사용합니다.

현재 Node.js 실행 환경에서 팀 ZIP은 최대 20 MB를 받습니다. Neon에 원본 ZIP과 화면·동선·초기 작업본 버전 정보를 한 트랜잭션으로 보관합니다. 초기 작업본은 원본과 바이트가 같아서 두 버전 ID가 같은 ZIP 바이트를 참조합니다. 숨김 파일과 비공개 설정 파일이 든 ZIP은 팀 가져오기 전에 정리해야 합니다. Functions나 프록시를 앞에 두는 배포에서는 해당 서비스의 업로드·다운로드 한도가 우선합니다.

팀 URL은 멤버십이 있는 브라우저에서 다시 열 수 있습니다. 참여 코드는 합류 요청에만 쓰이고, 프로젝트 메타데이터와 ZIP은 각 조회마다 서버가 게스트 세션과 팀 멤버십을 확인합니다. 공유 작업본은 편집권을 가진 탭에서 바꿀 수 있습니다. 페이지 프레임을 옮기면 같은 팀 캔버스에 위치가 동기화되고, 다시 열면 저장된 배치가 복원됩니다. 캔버스의 시점과 확대 상태는 브라우저별로 저장됩니다.

### 팀 프레임 댓글

Neon SQL Editor에서 `lib/server/team-comment-schema.sql`을 실행합니다. 댓글은 프레임 ID와 미리보기 문서 내 좌표로 저장하며 팀 멤버십의 표시 이름을 읽습니다. Next.js의 Node.js 팀 댓글 API는 SSE 연결로 Neon의 댓글 변경 버전을 확인하고, 바뀐 경우에만 스냅샷을 전송합니다. 재연결마다 최신 스냅샷을 다시 읽습니다. 리버스 프록시를 사용한다면 이 경로에서 응답 버퍼링을 끕니다.

### 팀 편집권과 공유 작업본

Neon SQL Editor에서 `lib/server/team-editing-schema.sql`을 실행합니다. 팀 편집권은 프로젝트마다 브라우저 탭 하나에 부여하며, 편집 중 8초마다 갱신합니다. 편집 종료 시 해제되고, 탭이 닫히거나 갱신이 끊기면 마지막 갱신 후 28초에 만료됩니다.

팀 적용·되돌리기는 기존 멤버십과 편집권, 작업본 버전을 서버에서 확인합니다. 원본 ZIP은 유지하고 변경 파일의 바이트와 새 버전 정보를 Neon에 함께 저장합니다. 기존 댓글 SSE가 편집권과 새 버전을 알리면 팀 브라우저는 변경된 작업본을 다시 읽습니다. 팀 검사는 각 사용자의 작업판에서 독립적으로 실행됩니다.

### 팀원 커서

팀원 커서는 댓글 SSE로 함께 전달합니다. 빈 캔버스에서는 캔버스 좌표를, 미리보기 안에서는 프레임 ID와 문서 좌표를 사용합니다. 프로젝트 멤버의 탭별 위치를 PostgreSQL에서 공유해 서로 다른 서버에 연결된 브라우저에서도 표시합니다. 마지막 갱신에서 5.5초가 지나면 해당 커서의 표시가 만료됩니다.
## 통합 워크스페이스 로컬 설정

`newdesign/`에서 `npm ci`를 실행하면 이 앱과 저장소 루트의 공통 코드에 필요한 패키지를 각각의 `package-lock.json`으로 설치합니다. 같은 폴더에서 `npm run dev -- --hostname 127.0.0.1 --port 3100`으로 실행합니다. 루트 앱은 기존 Figma API 및 검토 규칙을 제공하고, 로봇 앱이 사용자 화면을 제공합니다.

격리된 로컬 PostgreSQL에 루트의 `migrations/001_account.sql`, `migrations/008_password_accounts.sql`과 `newdesign/lib/server/`의 `team-schema.sql`, `team-layout-schema.sql`, `team-comment-schema.sql`, `team-editing-schema.sql`, `figma-schema.sql`, `review-history-schema.sql`을 이 순서로 적용합니다. 기존 로컬 팀 DB에서는 갱신된 `team-schema.sql`을 다시 적용하면 하위 검토 작업을 저장할 수 있습니다. 개인 계정 동기화는 기존 계정 테이블과 `DATABASE_URL`, `AUTH_SECRET`을 사용합니다. 첫 동기화 요청에서 `personal-project-schema.sql`을 적용하며, 런타임 DB 역할의 테이블 생성 권한이 제한된 환경에서는 이 파일을 미리 적용합니다. 연결 정보와 인증 설정은 `newdesign/.env.example`을 참고해 로컬 환경 파일에 넣습니다.

로컬 Google 로그인은 브라우저 주소와 `AUTH_URL`을 같은 `http://localhost:<포트>`로 맞추고 Google OAuth 클라이언트에 그 주소의 `/api/auth/callback/google`을 등록합니다. 예를 들어 3198로 실행하면 `http://localhost:3198/api/auth/callback/google`입니다. Google 로그인에는 `AUTH_GOOGLE_ID`와 `AUTH_GOOGLE_SECRET`이 필요합니다. Figma는 별도의 OAuth 앱과 HTTPS 콜백 `/api/figma/callback`이 필요합니다. 로컬 중계가 필요하면 기존 `scripts/figma-callback-relay.mjs`를 사용해 이 로봇 앱의 포트로 전달합니다. Figma 프레임 분석에는 OpenRouter 설정이 필요합니다. 분석 서비스에 연결되지 않아도 프레임을 저장해 수동으로 검토할 수 있습니다.
# 개인 ZIP 판정 기준과 검증

개인·팀 ZIP 검사는 엑셀에서 가져온 13개 유형과 SQLite에서 검색한 사례, 판정기준표의 적용 조건과 예외를 AI에 전달한다. 코드 규칙은 검토할 후보와 위치를 제공한다. AI가 해당 유형의 요건과 ZIP 원문의 근거를 인용해 판정하고 화면 요소까지 연결되면 발견 마커를 표시한다. 제외된 후보는 판정 기록에, 근거가 부족하거나 같은 위치의 판정이 충돌한 항목은 추가 확인에 남긴다. 라이브러리 문구는 용어와 설명을 연결한다. 아래 표의 SQLite 열은 기존 상세 규칙이며 공란은 기존 상세 규칙이 없다는 뜻이다. 공란인 유형도 공식 판정기준표를 모델 입력에 포함한다.

| 엑셀 ID / 앱 ID | 기존 SQLite 상세 규칙 | 엑셀·라이브러리 설명을 적용할 때 확인할 조건 |
| --- | --- | --- |
| 1.1 / renewal | | 실제 갱신과 사전 고지·동의 확인. 체험 문구만으로는 불충분 |
| 1.2 / drip | | 필수 비용과 최초 고지 시점 비교. 결제 화면의 수수료 문구만으로는 불충분. 정적 ID `2` |
| 2.1 / preselect | | 조작 전에 선택돼 있었는지, 유료 선택의 해제가 가능한지 확인. 정적 ID `3` |
| 2.2 / hierarchy | `choice_hierarchy` | 버튼의 위계 차이와 선택을 바꿀 정도의 시각적 불균형 구분 |
| 2.3 / discount | | 표시된 타이머와 실제 가격·할인 종료 조건 구분 |
| 2.4 / reviews | | 별점 표시와 조작·선별 노출 구분 |
| 2.5 / bait | | 가격·상품 변경과 실제 구매 가능성 및 전환 조건 확인 |
| 2.6 / ad | | 광고 여부와 광고라는 사실의 식별 가능성 확인 |
| 2.7 / trick | | 질문 문구와 클릭의 실제 결과 비교 |
| 3.1 / cancel | `cancel_channel`, `cancel_friction`, `cancel_discoverability` | 설문 존재와 건너뛰기 불가 구분. 가입과 해지 단계, 입력 필요성 비교 |
| 3.2 / hidden | `withdrawal_disclosure`, `withdrawal_misstatement` | 개별 화면의 문구와 전체 흐름의 구체적 고지 구분 |
| 3.3 / compare | | 가격 비교에 필요한 단위·조건의 동일성 확인 |
| 4.1 / repeat | `repeated_interference` | 이전 거절이 있었는지, 재노출 시점과 예외 확인 |

엑셀 위치가 저장소 옆일 때 `python scripts/import-pattern-workbook.py ../../Lighter-pattern-dataset.xlsx`로 가져온다. 첫 시트와 사례 셀 위치, 메모의 출처, 워크북 해시는 생성 데이터에 남는다. 앱의 개인 ZIP 검사 API가 버전 변경을 감지할 때에만 개인 근거 테이블을 다시 채운다. 기존 출처 DB의 연결 테이블은 유지한다. 정적 규칙과 검색 비교를 실행하려면 `node --experimental-strip-types --test scripts/personal-review.test.mts`를 사용한다.

후속 설계에서 논문·가이드 문단을 문서 버전, 쪽수, 유형 ID와 함께 보조 근거로 색인한다. 사용자 사례는 동의 범위를 기록하고 비식별 처리한 뒤 별도 검토 테이블에 저장한다. 중복 확인, 정정, 팀 승인 이력을 거쳐 승인된 버전만 검색에 추가한다. 보조 근거의 개정과 공식 정의·색상 기준 개정을 각기 버전으로 관리하며 검사마다 사용한 버전을 기록한다.
