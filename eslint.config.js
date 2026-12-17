// 루트 ESLint — 루트 scripts(가드 · 게이트 검사)만 본다. apps · packages는 workspace마다 자기 설정으로 돈다
import globals from "globals"
import { base } from "@vso/config/eslint"

export default [
  { ignores: ["apps/", "packages/"] },
  ...base(),
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    // 부품 쪽 검사는 page.evaluate로 브라우저에서 도는 함수를 함께 둔다
    files: ["scripts/checks/check-ui.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]
