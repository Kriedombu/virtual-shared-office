import { appParts, e2eParts, web } from "@vso/config/eslint-web"

// 웹 앱 — 공통 설정 + kriedombu-ui 컴포지션 린트(D-005) + 앱 값 · 문구 규칙(판정 표 07 W1-14 · W1-15) + E2E 모듈 전역
// 끝 두 블록: 개발 전용 디자인 확인 쪽(src/design — 납품 전 지움). 글은 그 쪽 폴더의 messages.ts 한 파일(값 규칙만 남김) · 만드는 스크립트(.mjs)는 Node에서 돈다
const appValueRule = appParts()[1].rules
export default [
  ...web(),
  ...appParts(),
  ...e2eParts(),
  { files: ["src/design/*/messages.ts"], rules: appValueRule },
  {
    files: ["src/design/**/*.mjs"],
    languageOptions: {
      globals: {
        URL: "readonly",
        console: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
        process: "readonly",
      },
    },
  },
]
