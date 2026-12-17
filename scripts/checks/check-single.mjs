// 번들마다 React · react-dom · TanStack Query · kriedombu-ui가 한 벌인지 — 두 판이 섞이면 exit 1(D-002 · D-004)
// kriedombu-ui: Context를 나눠 갖는 패키지라 두 벌이면 테마 · 문구가 갈린다(packages/ui가 peer로 받는다 — 판정 표 06 U-12)
// 출처: 첫날 확인 scratch/mono/tools/check-single.cjs
// 사용: node scripts/checks/check-single.mjs [번들 폴더...] (없으면 BUNDLES 전부)
import { BUNDLES, bundleSources } from "./sourcemaps.mjs"

const PACKAGES = [
  "react",
  "react-dom",
  "@tanstack/react-query",
  "@tanstack/query-core",
  "react-native",
  "kriedombu-ui",
]
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : BUNDLES

let bad = 0
for (const dir of dirs) {
  const b = bundleSources(dir)
  if (!b || b.maps === 0) {
    console.log(`${dir}: 소스 맵 없음 — 빌드를 먼저 합니다`)
    bad = 1
    continue
  }
  const seen = Object.fromEntries(PACKAGES.map((p) => [p, new Set()]))
  for (const s of b.sources) {
    const m = s.match(/\.pnpm\/([^/]+)\/node_modules\/((?:@[^/]+\/)?[^/]+)\//)
    if (m && seen[m[2]]) seen[m[2]].add(m[1])
  }
  const counts = PACKAGES.map((p) => `${p} ${seen[p].size}`).join(" · ")
  const dup = PACKAGES.filter((p) => seen[p].size > 1)
  if (dup.length) {
    bad = 1
    console.log(
      `${dir}: 두 벌 이상 — ${dup.map((p) => `${p}(${[...seen[p]].join(" | ")})`).join(" · ")}`
    )
  } else {
    console.log(`${dir}: 한 벌 — ${counts}`)
  }
}
process.exit(bad)
