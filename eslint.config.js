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
]
