// 진입점 경계 — 번들러가 조용히 통과시킨 위반을 소스 맵으로 잡는다(D-004)
// 출처: 첫날 확인 scratch/mono/tools/check-boundary.cjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { bundleSources } from "./sourcemaps.mjs"

const API_HOOKS = "packages/api/src/hooks"
const REALTIME_NATIVE = "packages/realtime/src/native"
const REALTIME_BROWSER = "packages/realtime/src/browser"
// 웹 부품(kriedombu-ui 위) — 모바일 번들에 들어가면 안 된다(판정 표 06 U-12)
const UI = "packages/ui/src"
// SVG의 CSS 읽기(react-native-svg/css → css-select → css-what) — 감사에서 무시한 css-what 취약점 셋(D-051)
// ios · android 번들에는 QR 라이브러리의 로고 부품(react-native-qrcode-svg LogoSVG/index.native.js)이 끌고 들어온다 —
// 그 부품은 logoSVG 속성을 넘길 때만 CSS를 읽고, 앱은 logoSVG · react-native-svg/css를 쓰지 않는다(린트가 막음 — apps/mobile eslint.config.mjs).
// 웹 번들(LogoSVG/index.js)에는 들어오지 않는다 — 여기서 본다
const SVG_CSS = "node_modules/css-what/"
const SVG_CSS_SELECT = "node_modules/css-select/"
// css-select가 끄는 domutils — 감사에서 무시한 domutils 여섯(D-084)도 같은 길
const SVG_DOMUTILS = "node_modules/domutils/"
// 알림 패키지 — Expo 알림은 웹을 지원하지 않는다. 웹 내보내기는 아무것도 하지 않는 notify-os.ts만(판정 표 20 NT-17 · NT-22)
const NOTIFICATIONS = "node_modules/expo-notifications/"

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
  // 웹 내보내기는 브라우저 어댑터(탭 숨김 규칙 — 판정 표 15 정할 것 10 · MB-3 · MB-54)
  [
    "apps/mobile/dist-web",
    API_HOOKS,
    UI,
    REALTIME_NATIVE,
    SVG_CSS,
    SVG_CSS_SELECT,
    SVG_DOMUTILS,
    NOTIFICATIONS,
  ],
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
  // react-native-svg가 들어 있어야 웹의 SVG_CSS 판정이 QR 그림을 덮는다 · ios · android에 알림 패키지가 있어야 웹의 NOTIFICATIONS 판정이 뜻을 가진다
  [
    "apps/mobile/dist-ios",
    REALTIME_NATIVE,
    "packages/api/src/index",
    "node_modules/react-native-svg/",
    NOTIFICATIONS,
  ],
  [
    "apps/mobile/dist-android",
    REALTIME_NATIVE,
    "packages/api/src/index",
    "node_modules/react-native-svg/",
    NOTIFICATIONS,
  ],
  [
    "apps/mobile/dist-web",
    REALTIME_BROWSER,
    "packages/api/src/index",
    "node_modules/react-native-svg/",
  ],
]

// 모바일 번들에 Node 전용 API 기대가 없음(판정 표 15 MB-4 · D-019) — 번들 글(웹 .js · ios/android Hermes 바이트코드 .hbc의 문자열 표)을 훑는다
// - 단독 이름 Buffer · process.versions · "node:…" 모듈 이름
// - 받는 것 하나: expo-modules-core uuid.web의 `eval('require')('node:crypto')` — crypto와 window가 모두 없을 때(Node)만 도는 대체 길이라 브라우저에서는 닿지 않음
const NODE_API = [
  ["Buffer", /(?<![A-Za-z0-9_$])Buffer(?![A-Za-z0-9_$])/g],
  ["process.versions", /process\.versions/g],
  ["node: 모듈", /["'`]node:[a-z_/]+["'`]/g],
]
const NODE_API_ALLOWED = ["eval('require')('node:crypto').randomUUID()"]
const MOBILE_BUNDLES = [
  "apps/mobile/dist-ios",
  "apps/mobile/dist-android",
  "apps/mobile/dist-web",
]

function bundleFiles(dir) {
  const out = []
  ;(function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(?:js|hbc)$/.test(p)) out.push(p)
    }
  })(dir)
  return out
}

/** 번들 글에서 Node 전용 API 흔적 — 받는 꼴을 지운 뒤 센다 */
function nodeApiHits(text) {
  let rest = text
  for (const a of NODE_API_ALLOWED) rest = rest.split(a).join("")
  return NODE_API.flatMap(([name, re]) =>
    (rest.match(re) ?? []).map((m) => `${name}: ${m}`)
  )
}

let bad = 0
for (const dir of MOBILE_BUNDLES) {
  if (!existsSync(dir)) continue
  const files = bundleFiles(dir)
  const hits = files.flatMap((f) =>
    nodeApiHits(readFileSync(f, "latin1")).map((h) => `${f} — ${h}`)
  )
  if (files.length === 0) {
    bad = 1
    console.log(`${dir}: Node 전용 API 검사 대상 없음`)
  } else if (hits.length) {
    bad = 1
    console.log(`${dir}: Node 전용 API(MB-4) — ${hits.slice(0, 5).join(" · ")}`)
  } else {
    console.log(`${dir}: Node 전용 API 없음(Buffer · process.versions · node:)`)
  }
}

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
