---
name: "Lighter — Korean Dark-Pattern Audit & Design Studio"
description: "Warm-white, high-legibility Korean design system with deep charcoal text, vivid lime primary action accents, and restrained orange diagnostic markers."
---

## Overview

Lighter는 웹사이트와 시안 속 다크패턴을 미리 발견하고, 원래 디자인을 최대한 유지하면서 소비자가 더 분명하게 선택할 수 있도록 개선안을 제안하는 데스크톱 웹서비스다. UX/UI 디자이너에게는 정갈한 디자인 도구처럼, 쇼핑몰을 직접 운영하는 사용자에게는 처음 봐도 바로 이해할 수 있는 친절한 안내자처럼 느껴져야 한다.

전체 인터페이스는 **Minimalism + Modern Utility** 스타일을 따른다. 따뜻한 흰색 바탕 위에 짙은 차콜 텍스트와 얇은 구분선, 넉넉한 여백으로 정보를 정리하며, 과한 그라데이션·장식용 배지·불필요한 통계 카드는 배제한다. 특히 스튜디오 화면에서는 Lighter 자체 UI가 한 발 물러서고 사용자가 올린 쇼핑몰 화면이 가장 크고 선명하게 보이도록 구성한다.

## Colors

따뜻한 흰색 바탕(`surface: #FAF9F5`)과 짙은 차콜 텍스트(`on-surface: #1E1F1C`)를 기본으로, 핵심 실행 버튼과 브랜드 포인트에는 선명한 라임(`primary-container: #B9EB3B` + `on-primary-container: #1B2600`)을 사용한다. 밝은 라임색 버튼 위에는 항상 짙은 글씨를 올려 가독성을 확보한다.

의심 위치와 위험 표시는 주황색(`warning: #D95D0F`, `warning-container: #FFF3EB`)을 제한적으로 사용하며, 색상에만 의존하지 않고 반드시 아이콘(`!` 또는 `warning`)과 텍스트 라벨을 함께 표기한다. 검사 대상인 '오후상점' 데모 쇼핑몰은 아이보리(`shop-ivory: #FAF7F2`)와 짙은 브라운(`shop-brown: #3B2B22`) 토큰으로 Lighter UI와 시각적으로 명확히 구분한다.

```yaml
colors:
  primary: "#4D6700"
  on-primary: "#FFFFFF"
  primary-container: "#B9EB3B"
  on-primary-container: "#1B2600"
  secondary: "#4A5238"
  on-secondary: "#FFFFFF"
  secondary-container: "#E8EDD9"
  on-secondary-container: "#28301B"
  warning: "#C85103"
  on-warning: "#FFFFFF"
  warning-container: "#FFF3EB"
  on-warning-container: "#7A2E00"
  success: "#2F6B2E"
  on-success: "#FFFFFF"
  success-container: "#EAF5E9"
  on-success-container: "#194318"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#7A0C06"
  background: "#FAF9F5"
  on-background: "#1E1F1C"
  surface: "#FAF9F5"
  surface-dim: "#EAE8E1"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F5F3EC"
  surface-container: "#EFECE4"
  surface-container-high: "#E6E3DA"
  surface-container-highest: "#DDD9CE"
  on-surface: "#1E1F1C"
  on-surface-variant: "#575851"
  outline: "#85867D"
  outline-variant: "#DFDDD4"
  inverse-surface: "#1E1F1C"
  inverse-on-surface: "#FAF9F5"
  shop-ivory: "#FAF7F2"
  shop-ivory-deep: "#F2ECE1"
  shop-brown: "#3B2B22"
  shop-brown-muted: "#6E5A4F"
  shop-border: "#E5DDD0"
```

## Typography

제목과 본문은 한국어 가독성이 뛰어난 **Noto Sans KR**을 사용하고, 파일명·경로·수치·코드 표기에는 **Red Hat Mono**를 사용한다. 모든 숫자(금액, 시각, 건수)는 `tabular-nums`를 적용해 정렬감을 유지한다.

```yaml
typography:
  display-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 52px
    letterSpacing: -0.8px
  display-lg-mobile:
    fontFamily: "Noto Sans KR"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Noto Sans KR"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.3px
  title-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Noto Sans KR"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Noto Sans KR"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

1440px 데스크톱을 기준으로 설계한다. 일반 앱 화면(작업 저장소, 프로젝트 내부, 다크패턴 라이브러리)은 최대 1200px 콘텐츠 영역과 상단 64px 글로벌 내비게이션을 공유한다. 디자인 스튜디오 화면(웹사이트 스튜디오, 이미지 검사 결과, Figma 시안 검토)은 작업 공간을 넓게 쓰기 위해 상단 56px 편집 헤더 + 3단 분할(좌측 목록 260px, 중앙 캔버스 `1fr` 전체 너비의 절반 이상, 우측 근거/개선안 패널 360px) 레이아웃을 사용한다. 4px 기본 그리드와 8px 단위 간격을 따른다.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
```

## Elevation & Depth

그림자나 유리 효과(blur) 대신 **얇은 1px 구분선(`outline-variant: #DFDDD4`)**과 **미세한 표면 톤 차이(`surface` → `surface-container-low` → `surface-container-lowest`)**로 계층을 만든다. 모달이나 드롭다운처럼 화면 위에 뜨는 요소에만 최소한의 얕은 그림자(`shadow-sm`)를 허용한다.

## Shapes

정갈하고 실용적인 도구 인상을 주기 위해 과도하게 둥근 모서리를 피하고 `8px`과 `12px`을 중심으로 사용한다.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

상태 변화(호버, 선택, 탭 전환)는 120ms 내에 즉각 반응하고, 모달과 패널 전환은 200ms 감속 곡선으로 자연스럽게 열린다. 장식용 루프 애니메이션은 사용하지 않는다.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **어조:** 차분하고 명료하며, 전문 용어 대신 누구나 바로 알아들을 수 있는 한국어를 사용한다. ("유료 옵션이 미리 선택돼 있어 사용자가 의도치 않게 추가 비용을 낼 수 있어요.")
- **브랜드 표기:** 서비스 이름은 항상 `Lighter`로 표기한다.
- **버튼 라벨:** 모든 버튼과 액션은 한국어 동사형으로 통일한다(`프로젝트 시작하기`, `개선안 적용`, `변경 미리보기`, `ZIP 다운로드`).
- **경고 및 상태 표현:** 위험 여부는 주황색 포인트와 함께 `!` 아이콘·텍스트 라벨을 반드시 병기한다. 근거와 출처가 없는 자료는 지어내지 않고 `자료 준비 중`으로 표기한다.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
