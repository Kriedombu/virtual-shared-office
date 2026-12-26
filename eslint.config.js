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
      // 판정 표 15 — 모바일 웹 내보내기 시험 · 간격 대조 짝 쪽도 page.evaluate로 잰다
      "scripts/checks/check-mobile-web.mjs",
      "scripts/capture-mobile-pairs.mjs",
      "scripts/lib/part-size.mjs",
      // 흐름 실행기 — 모듈이 실패한 때 페이지마다 초점 상태를 page.evaluate로 읽는다(검증기록 13 §11-10)
      "scripts/check-flow-engines.mjs",
      // 판정 표 17 — 성능 기록은 addInitScript로 페이지 기록기를 심는다
      "scripts/perf.mjs",
      // 판정 표 13 DR-54 — 웹 시연 녹화는 addInitScript로 커서 · 자막을 얹고 page.evaluate로 명령 진행을 적는다(D-064)
      "scripts/record-demo.mjs",
      // 판정 표 13 DR-26 — 공개 주소 반영 시간은 addInitScript로 발행 기록 · 그림 표지를 읽는다(D-110)
      "scripts/measure-public.mjs",
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]
