// 번들 소스 맵 읽기 — 검사 둘(check-single · check-boundary)이 함께 쓴다
// 출처: 첫날 확인 scratch/mono/tools/check-single.cjs · check-boundary.cjs(Metro 웹의 인덱스 맵 sections까지 푼다)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const sourcesOf = (map) =>
  map.sections ? map.sections.flatMap((s) => sourcesOf(s.map)) : map.sources

/** 폴더 안 .map 파일들의 sources 목록 — 폴더가 없으면 null */
export function bundleSources(dir) {
  if (!existsSync(dir)) return null
  const maps = []
  ;(function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (p.endsWith(".map")) maps.push(p)
    }
  })(dir)
  return {
    maps: maps.length,
    sources: maps.flatMap((m) =>
      sourcesOf(JSON.parse(readFileSync(m, "utf8")))
    ),
  }
}

/** 검사할 번들 — 웹 앱 셋(Vite)과 모바일 내보내기 셋(Metro) */
export const BUNDLES = [
  "apps/web/dist",
  "apps/admin/dist",
  // admin 공개 데모 배포 빌드(vite --mode demo — 판정 표 10 AD-48 화면 잠금)
  "apps/admin/dist-demo",
  "apps/kiosk/dist",
  "apps/mobile/dist-ios",
  "apps/mobile/dist-android",
  "apps/mobile/dist-web",
]
