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
    // 부품 쪽 검사 · 화면 흐름 E2E 도우미는 page.evaluate로 브라우저에서 도는 함수를 함께 둔다
    files: [
      "scripts/checks/check-ui.mjs",
      "scripts/lib/flow-helpers.mjs",
      "scripts/lib/flow-admin.mjs",
      "scripts/lib/flow-kiosk.mjs",
      // 판정 표 13 — 연기 시험 · 대표 화면도 page.evaluate · addInitScript로 브라우저 함수를 둔다
      "scripts/smoke.mjs",
      "scripts/capture-screens.mjs",
      "scripts/measure-render.mjs",
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]
