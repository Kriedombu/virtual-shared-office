// 진입점 경계 — 번들러가 조용히 통과시킨 위반을 소스 맵으로 잡는다(D-004)
// 출처: 첫날 확인 scratch/mono/tools/check-boundary.cjs
import { bundleSources } from "./sourcemaps.mjs"

const API_HOOKS = "packages/api/src/hooks"
const REALTIME_NATIVE = "packages/realtime/src/native"
const REALTIME_BROWSER = "packages/realtime/src/browser"
// 웹 부품(kriedombu-ui 위) — 모바일 번들에 들어가면 안 된다(판정 표 06 U-12)
const UI = "packages/ui/src"

// [번들 폴더, 들어 있으면 안 되는 경로...]
const RULES = [
  // 웹 번들에 React Native 어댑터 없음
  ["apps/web/dist", REALTIME_NATIVE],
  ["apps/admin/dist", REALTIME_NATIVE],
  ["apps/admin/dist-demo", REALTIME_NATIVE],
  ["apps/kiosk/dist", REALTIME_NATIVE],
  // 모바일 번들에 api 훅 진입점 · 웹 부품(packages/ui) 없음(React 판이 다르다) · ios/android에는 브라우저 어댑터도 없음
  ["apps/mobile/dist-ios", API_HOOKS, REALTIME_BROWSER, UI],
  ["apps/mobile/dist-android", API_HOOKS, REALTIME_BROWSER, UI],
  ["apps/mobile/dist-web", API_HOOKS, UI],
]

// 검사가 실제 대상을 갖는지 — 경계 양쪽 진입점이 번들에 들어 있어야 한다
const MUST = [
  // 웹 앱 번들에 ui가 들어 있어야 check:single의 kriedombu-ui 한 벌 판정이 ui를 덮는다(판정 표 06 U-12 남은 줄 · 07 W1-15)
  ["apps/web/dist", API_HOOKS, REALTIME_BROWSER, UI],
  // admin도 같은 판정이 ui · 훅 · 브라우저 어댑터를 덮는다(판정 표 10 AD-11)
  ["apps/admin/dist", API_HOOKS, REALTIME_BROWSER, UI],
  ["apps/admin/dist-demo", API_HOOKS, REALTIME_BROWSER, UI],
  // kiosk도 같은 판정이 ui · 브라우저 어댑터를 덮는다(판정 표 11 KI-4 — api는 `.`만 써서 훅은 없음)
  ["apps/kiosk/dist", REALTIME_BROWSER, UI],
  ["apps/mobile/dist-ios", REALTIME_NATIVE, "packages/api/src/index"],
  ["apps/mobile/dist-android", REALTIME_NATIVE, "packages/api/src/index"],
]

let bad = 0
for (const [dir, ...forbidden] of RULES) {
  const b = bundleSources(dir)
  if (!b || b.maps === 0) {
    console.log(`${dir}: 소스 맵 없음 — 빌드를 먼저 합니다`)
    bad = 1
    continue
  }
  const hits = forbidden.filter((f) => b.sources.some((s) => s.includes(f)))
  if (hits.length) {
    bad = 1
    console.log(`${dir}: 경계 위반 — ${hits.join(" · ")}`)
  } else {
    console.log(`${dir}: 경계 지킴 — 없음: ${forbidden.join(" · ")}`)
  }
}
for (const [dir, ...required] of MUST) {
  const b = bundleSources(dir)
  const missing = required.filter((r) => !b?.sources.some((s) => s.includes(r)))
  if (missing.length) {
    bad = 1
    console.log(`${dir}: 검사 대상 없음 — ${missing.join(" · ")}`)
  }
}
process.exit(bad)
