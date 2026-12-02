---
name: "LIGHTER — Dark Pattern Design Studio"
description: "Crisp light-mode editorial & precision editor design system for LIGHTER, featuring cobalt-blue selection geometry, cool slate-blue studio surfaces, citron-lime scanner light, and Noto Sans KR typography."
---

## Overview

LIGHTER is a Korean web-based design studio where product planners and designers import existing shopping or subscription screens, inspect suspected dark patterns in context, compare improvements side by side, and edit them directly on the canvas.

The visual language blends **high-precision vector editor clarity** with **editorial restraint**:
- **Surfaces:** Clean white (`#FFFFFF`) and cool blue-gray (`#F4F7FB`) studio grounds with subtle dot-grid and architectural blueprint lines.
- **Ink & Hierarchy:** Deep ink (`#111827`) for primary Korean copy and strong weight contrast between bold headlines (`700`–`800`) and clean body text (`400`–`500`).
- **Cobalt Selection & Citron Scanner:** Vivid cobalt blue (`#1D4ED8` / `#2563EB`) anchors primary actions, selection bounding boxes, square corner handles, and connector lines. A pale citron-lime beam (`#E4F9A6`) is reserved exclusively for the LIGHTER scanner light that reveals hidden UI choices.
- **Semantic Markers:** Red `!` badges (`#DC2626`) mark high-priority warnings; amber `?` badges (`#D97706`) mark contextual cautions; emerald (`#059669`) marks resolved elements.

## Colors

White and cool blue-gray surfaces keep long studio sessions comfortable, while cobalt blue and semantic markers draw immediate focus to interactive controls and detected dark patterns. Citron lime is used strictly for the scanner light beam.

```yaml
colors:
  cobalt-selection: "#2563EB"
  scanner-lime: "#E4F9A6"
  scanner-lime-border: "#A3E635"
  warning-amber: "#F59E0B"
  on-warning-amber: "#1F1600"
  warning-amber-container: "#FEF3C7"
  on-warning-amber-container: "#78350F"
  alert-red: "#DC2626"
  on-alert-red: "#FFFFFF"
  alert-red-container: "#FEE2E2"
  on-alert-red-container: "#7F1D1D"
  resolved-green: "#059669"
  on-resolved-green: "#1C1C1C"
  resolved-green-container: "#D1FAE5"
  on-resolved-green-container: "#064E3B"
  light:
    primary: "#1D4ED8"
    on-primary: "#FFFFFF"
    primary-container: "#DBEAFE"
    on-primary-container: "#1E3A8A"
    secondary: "#475569"
    on-secondary: "#FFFFFF"
    secondary-container: "#E2E8F0"
    on-secondary-container: "#1E293B"
    tertiary: "#0F766E"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#CCFBF1"
    on-tertiary-container: "#134E4A"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    surface-dim: "#E2E8F0"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F4F7FB"
    surface-container: "#EDF2F8"
    surface-container-high: "#E2E8F0"
    surface-container-highest: "#CBD5E1"
    on-surface: "#0F172A"
    surface-variant: "#E2E8F0"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#CBD5E1"
    inverse-surface: "#1E293B"
    inverse-on-surface: "#F8FAFC"
    inverse-primary: "#93C5FD"
    shadow: "#0F172A"
    scrim: "#0F172A"
  dark:
    primary: "#93C5FD"
    on-primary: "#002682"
    primary-container: "#1E40AF"
    on-primary-container: "#DBEAFE"
    secondary: "#CBD5E1"
    on-secondary: "#1E293B"
    secondary-container: "#334155"
    on-secondary-container: "#F1F5F9"
    tertiary: "#5EEAD4"
    on-tertiary: "#134E4A"
    tertiary-container: "#115E59"
    on-tertiary-container: "#CCFBF1"
    error: "#FCA5A5"
    on-error: "#7F1D1D"
    error-container: "#991B1B"
    on-error-container: "#FEE2E2"
    background: "#0F172A"
    on-background: "#F1F5F9"
    surface: "#0F172A"
    surface-dim: "#0B1120"
    surface-bright: "#1E293B"
    surface-container-lowest: "#0B1120"
    surface-container-low: "#1E293B"
    surface-container: "#243044"
    surface-container-high: "#334155"
    surface-container-highest: "#475569"
    on-surface: "#F1F5F9"
    surface-variant: "#334155"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
    inverse-surface: "#F1F5F9"
    inverse-on-surface: "#0F172A"
    inverse-primary: "#1D4ED8"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

Korean headlines and UI copy use **Noto Sans KR** (substituted for Pretendard, which is not hosted on Google Fonts) with a clear weight distinction: `800`/`700` for display and section headings, `600` for labels and UI controls, and `400` for readable body text. Technical identifiers, file names, and zoom percentages use **Space Mono** with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 48px
    fontWeight: 800
    lineHeight: 58px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Noto Sans KR"
    fontSize: 30px
    fontWeight: 800
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Noto Sans KR"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Noto Sans KR"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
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
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Noto Sans KR"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Space Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop screens target `1440px` (tested at `1280px` laptop and `390px` mobile breakpoints). Marketing, Project, and Library pages use a centered max-width container (`max-w-[1280px]`) with `32px` horizontal padding on desktop and `16px` on mobile. The Design Studio uses a full-bleed `min-h-screen` workspace shell with a `52px` top toolbar, collapsible `260px` left rail, fluid dot-grid center canvas, and `360px` right review/AI panel.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on **crisp 1px hairline borders** (`outline-variant`) and subtle tonal surface stepping (`surface` → `surface-container-low` → `surface-container`) rather than heavy drop shadows. Only floating canvas overlays (popovers, marker tooltips, zoomed inspection lenses, and modals) use soft tinted ambient shadows (`0 12px 32px -8px rgba(15, 23, 42, 0.12)`).

## Shapes

UI controls and studio panels use restrained, technical corner radii (`8px` default, `12px` for cards and panels, `16px` for modal/hero frames). Selection bounding boxes and square resize handles (`6px × 6px` white squares with `1.5px` cobalt borders) remain sharp (`0px`–`2px`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, purposeful, and honors `prefers-reduced-motion`. Interactive state transitions complete within `120ms`; panel reveals and canvas focus shifts use `220ms` ease-out curves. The hero scanner beam sweeps smoothly across the tilted browser mockup and pauses cleanly on the target element; when reduced motion is active, the beam rests directly over the highlighted control with its selection box and amber `?` marker visible immediately.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, calm, and helpful — speaking like a senior UX design lead rather than a legal lecture or alarmist scanner.
- **Language:** All visible UI copy, navigation, buttons, and realistic sample screens are written in natural Korean.
- **Evidence-first:** Observations describe what is visibly on screen (e.g., *"가격 인상에 동의하는 버튼은 중앙에 크게 보이지만, 결정을 미루는 버튼은 팝업 우측 상단에 작게 표시돼요."*) without fabricated statistics, user quotes, or enforcement counts.
- **Action-oriented labels:** Buttons name their exact outcome (*프로젝트 시작하기*, *분석 시작*, *개선안 확인하기*, *이 개선안 적용*, *내보내기*).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
