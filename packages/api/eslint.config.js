import { base, noNodeBuiltins, nodeBuiltinPattern } from "@vso/config/eslint"

// React 없는 패키지 — src에서 Node 내장 모듈을 가져오지 않는다(D-004)
// 진입점 .(hooks.ts 밖의 src)은 React · TanStack Query도 가져오지 않는다(판정 표 05 A-5) — 훅은 ./hooks(src/hooks.ts)에만
export default [
  // 생성 파일(계약에서 만든 타입) — 출처: web `eslint.config.mjs:50`(A-1b)
  { ignores: ["src/schema.d.ts"] },
  ...base(),
  noNodeBuiltins(),
  {
    files: ["src/**/*.ts"],
    ignores: ["src/hooks.ts", "**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: nodeBuiltinPattern.source,
              message:
                "React 없는 패키지(core · realtime · tokens · api)는 브라우저 · React Native에서도 돈다 — Node 내장 모듈을 가져오지 않는다(D-004)",
            },
            {
              regex: "^(react|react-dom|react-native|@tanstack/[^/]+)(/.*)?$",
              message:
                "api의 진입점 .은 React · TanStack Query 없이 돈다(모바일이 함께 씀) — 훅은 src/hooks.ts(./hooks)에만(판정 표 05 A-5)",
            },
          ],
        },
      ],
    },
  },
]
