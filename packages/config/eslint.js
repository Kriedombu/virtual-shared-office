// 공통 ESLint 설정 — ESLint 9(flat config) + typescript-eslint
// 출처: B2B backend eslint.config.js(js.configs.recommended · tseslint.configs.recommended 꼴)
import { builtinModules } from "node:module"
import js from "@eslint/js"
import globals from "globals"
import tseslint from "typescript-eslint"

export const ignores = {
  ignores: [
    "**/node_modules/",
    "**/dist/",
    "**/dist-*/",
    "**/.expo/",
    "**/coverage/",
  ],
}

/** 모든 workspace의 바탕 규칙 */
export function base() {
  return tseslint.config(
    ignores,
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      // [추가] D-022 — 문자열 값 유니언이 string에 묻히는 꼴("a" | string)을 막는다. 형 정보가 필요한 규칙이라 이 규칙만 형 정보로 돈다
      // 출처: typescript-eslint 규칙 문서 no-redundant-type-constituents · Typed Linting(projectService)
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parserOptions: {
          projectService: true,
        },
      },
      rules: {
        "@typescript-eslint/no-redundant-type-constituents": "error",
      },
    },
    {
      // 설정 파일(eslint.config.js · vite.config.ts 등)은 Node에서 돈다
      files: ["*.{js,mjs,cjs,ts}"],
      languageOptions: { globals: globals.node },
    }
  )
}

const NODE_MESSAGE =
  "React 없는 패키지(core · realtime · tokens · api)는 브라우저 · React Native에서도 돈다 — Node 내장 모듈을 가져오지 않는다(D-004)"

/** Node 내장 모듈 이름 — node: 접두가 없는 옛 이름과 그 하위 경로까지 */
export const nodeBuiltinPattern = new RegExp(
  `^(node:.*|(${builtinModules
    .filter((name) => !name.startsWith("_") && !name.startsWith("node:"))
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})(/.*)?)$`
)

/**
 * React 없는 패키지(core · realtime · tokens · api)의 src에서 Node 내장 모듈 가져오기를 막는다.
 * 번들러(Vite · Metro web)가 조용히 통과시킨 위반이라 린트로 막는다(첫날 확인 · D-004). 시험 파일은 뺀다
 */
export function noNodeBuiltins(files = ["src/**/*.{ts,tsx}"]) {
  return {
    files,
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: nodeBuiltinPattern.source, message: NODE_MESSAGE },
          ],
        },
      ],
    },
  }
}
