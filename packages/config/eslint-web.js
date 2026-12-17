// 웹 앱 · 웹 부품 패키지의 ESLint — 공통 설정 끝에 kriedombu-ui 컴포지션 린트(kuiLint)를 붙인다(D-005)
// 출처: kriedombu-ui docs/checks.md 「Composition lint」 · scratch/ui-vite eslint.config.js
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
