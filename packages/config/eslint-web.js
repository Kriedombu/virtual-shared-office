// 웹 앱 · 웹 부품 패키지의 ESLint — 공통 설정 끝에 kriedombu-ui 컴포지션 린트(kuiLint)를 붙인다(D-005)
// 출처: kriedombu-ui docs/checks.md 「Composition lint」 · scratch/ui-vite eslint.config.js
import globals from "globals"
import { kuiLint } from "kriedombu-ui/eslint"
import tseslint from "typescript-eslint"
import { base } from "./eslint.js"

export function web() {
  return [
    ...base(),
    // kuiLint는 parser를 정하지 않는다 → .ts/.tsx를 읽으려면 TS parser를 준다(scratch/ui-vite에서 확인)
    {
      files: ["**/*.{ts,tsx,mts,cts}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    ...kuiLint,
  ]
}

// ── packages/ui 전용 블록(판정 표 06 U-10 · U-12 · U-14) ─────────────────
// kuiLint의 no-raw-colors · no-raw-font-size · no-arbitrary-width는 className · style · SVG 속성 자리만 본다.
// 직접 만든 부품이 있는 packages/ui는 더 넓게 — 모든 글 리터럴 · 템플릿 글에서 색 값 · 크기 단위 · 임의 값 Tailwind를 막는다(5-2 4번)

const COLOR_HEX = String.raw`#[0-9a-fA-F]{3,8}\b`
const COLOR_FN = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`
const SIZE_UNIT = String.raw`(?:^|[^\w-])-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|pt|vh|vw|vmin|vmax|dvh|svh|ch|ex)\b`
// Tailwind 임의 값 「유틸-[값]」(w-[3px] · bg-[#fff]) · 임의 속성 「[속성:값]」 — CSS 속성 선택자([role="status"])는 걸지 않는다
const TW_ARBITRARY = String.raw`(?:^|[\s:])!?-?[a-z][\w-]*-\[[^\]\s]+\]|(?:^|[\s:])\[[a-z-]+:[^\]\s]+\]`

const UI_VALUE_MESSAGE =
  "packages/ui는 색 · 크기 숫자를 코드에 쓰지 않는다 — 테마 역할 var(--…) · kriedombu-ui 밀도 토큰 var(--kui-…) · 부품 속성으로(판정 표 06 U-10 · 5-2 4번)"
const UI_TEXT_MESSAGE =
  "packages/ui는 화면 문구를 품지 않는다 — 글은 앱의 src/messages.ts가 넘긴다(판정 표 06 U-14)"

/** 색 · 크기 숫자 · 임의 값 Tailwind — 안내 글만 받아 만든다(ui · 앱이 같은 꼴) */
function valueSelectors(message) {
  return [
    ...[COLOR_HEX, COLOR_FN, SIZE_UNIT, TW_ARBITRARY].flatMap((re) => [
      { selector: `Literal[value=/${re}/]`, message },
      { selector: `TemplateElement[value.raw=/${re}/]`, message },
    ]),
    // style 객체의 맨 숫자는 React가 px로 붙인다 — 0만 허용
    {
      selector: String.raw`JSXAttribute[name.name="style"] Property > Literal.value[raw=/^(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)$/]`,
      message,
    },
    {
      selector: `JSXAttribute[name.name="style"] Property > UnaryExpression.value > Literal`,
      message,
    },
  ]
}

/** 화면 문구 — 한글 글 리터럴 · JSX 안 글. 형 자리의 글(TS 리터럴 형 — 형 오류 안내)은 화면에 나오지 않아 뺀다 */
function textSelectors(message) {
  return [
    {
      selector: `Literal[value=/[가-힣]/]:not(TSLiteralType > Literal)`,
      message,
    },
    { selector: `TemplateElement[value.raw=/[가-힣]/]`, message },
    { selector: `JSXText[value=/[A-Za-z0-9가-힣]/]`, message },
  ]
}

/** 색 · 크기 숫자 · 임의 값 Tailwind(U-10) */
export const uiValueSelectors = valueSelectors(UI_VALUE_MESSAGE)

/** 화면 문구(U-14) */
export const uiTextSelectors = textSelectors(UI_TEXT_MESSAGE)

// ── 웹 앱 셋 전용 블록(판정 표 07 W1-14 · W1-15) ─────────────────────────
// 앱 src도 색 · 크기 숫자를 코드에 쓰지 않고(5-2 4번), 화면 문구는 src/messages.ts 한 파일(레포 CLAUDE.md 「디자인」)
const APP_VALUE_MESSAGE =
  "앱은 색 · 크기 숫자를 코드에 쓰지 않는다 — kriedombu-ui 부품 속성 · 테마 역할로(5-2 4번 · 판정 표 07 W1-15)"
const APP_TEXT_MESSAGE =
  "화면 문구는 src/messages.ts 한 파일에 둔다(레포 CLAUDE.md 「디자인」 · 판정 표 07 W1-14)"

/**
 * 웹 앱의 eslint.config.js 끝에 펼친다.
 * - src(messages.ts · 시험 뺌): 값 + 문구
 * - src 시험: 값
 */
export function appParts() {
  return [
    {
      files: ["src/**/*.{ts,tsx}"],
      ignores: ["src/messages.ts", "src/**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...valueSelectors(APP_VALUE_MESSAGE),
          ...textSelectors(APP_TEXT_MESSAGE),
        ],
      },
    },
    {
      files: ["src/**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": ["error", ...valueSelectors(APP_VALUE_MESSAGE)],
      },
    },
  ]
}

/**
 * 화면 흐름 E2E 모듈(e2e/*.mjs — 판정 표 07)은 Node에서 돌고, page.evaluate에 넘긴 함수는 브라우저에서 돈다
 * → 두 쪽 전역을 함께 준다(루트 scripts/checks/check-ui.mjs와 같은 꼴). 웹 앱의 eslint.config.js 끝에 펼친다
 */
export function e2eParts() {
  return [
    {
      files: ["e2e/**/*.mjs"],
      languageOptions: { globals: { ...globals.node, ...globals.browser } },
    },
  ]
}

/** packages끼리는 ui → tokens만(레포 CLAUDE.md 의존 그림 · U-12) — 형만 가져오는 것(import type)도 막는다 */
export const uiImportPatterns = [
  {
    regex: "^@vso/(?!tokens$|config(?:/|$))",
    message:
      "packages/ui는 packages 가운데 tokens에만 기댄다(형만 가져오기도 금지) — 상태 값 · 오류 꼴은 앱이 ui의 형으로 바꿔 넘긴다(판정 표 06 U-12)",
  },
]

/**
 * packages/ui의 eslint.config.js 끝에 펼친다.
 * - src(시험 뺌): 값 + 문구 + 가져오기
 * - src 시험 · sample(개발 전용 견본 쪽): 값 + 가져오기(견본 글은 sample/messages.ts 한 파일)
 */
export function uiParts() {
  const imports = ["error", { patterns: uiImportPatterns }]
  return [
    {
      files: ["src/**/*.{ts,tsx}"],
      ignores: ["**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...uiValueSelectors,
          ...uiTextSelectors,
        ],
        "no-restricted-imports": imports,
      },
    },
    {
      files: ["src/**/*.test.{ts,tsx}", "sample/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": ["error", ...uiValueSelectors],
        "no-restricted-imports": imports,
      },
    },
  ]
}
