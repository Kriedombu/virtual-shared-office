// 네이티브 지문 — EAS 업데이트(JS 묶음)를 깔린 빌드의 네이티브 코드와 맞을 때만 내보낸다(D-115)
// 까닭: 런타임 판은 SDK 판 정책(exposdk:58.0.0 — 길 2 Expo Go 때문에 바꿀 수 없음)이라 네이티브 모듈을 더해도 런타임이 그대로다.
//   그러면 업데이트가 그 모듈이 없는 옛 빌드에도 내려가 열자마자 죽고, expo-updates가 빌드 안 옛 묶음으로 되돌린다
//   (2026-12-27 — D-092가 AsyncStorage를 더한 뒤 12-22 iOS 시뮬레이터 빌드가 「AsyncStorage is null」로 되돌아가 옛 화면을 보임)
// 공식 문서: 런타임이 네이티브와 맞지 않으면 업데이트가 없는 네이티브 코드를 불러 죽는다(docs.expo.dev/eas-update/runtime-versions)
//   · @expo/fingerprint — 지문이 같으면 업데이트로 내도 되고, 다르면 새 빌드가 먼저(expo.dev/blog/fingerprint-your-native-runtime)
// 기록: apps/mobile/native-builds.json — 프로필마다 빌드 ID · 커밋 · 지문(`pnpm eas:build`가 적음)
// 막는 곳: `pnpm eas:update`(다르면 멈춤) · `pnpm test`(eas.test.mjs — 네이티브를 바꾸고 다시 빌드하지 않으면 빨강)
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { MOBILE_DIR, PROFILES } from "./eas-config.mjs"

export const RECORD = join(MOBILE_DIR, "native-builds.json")

/** 지금 작업 트리의 네이티브 지문(apps/mobile/fingerprint.config.cjs를 따름) */
export function nativeFingerprint(platform) {
  const r = spawnSync(
    join(MOBILE_DIR, "node_modules", ".bin", "fingerprint"),
    ["fingerprint:generate", "--platform", platform],
    { cwd: MOBILE_DIR, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  )
  if (r.status !== 0)
    throw new Error(
      `fingerprint 종료 ${r.status}: ${(r.stderr ?? "").slice(0, 300)}`
    )
  return JSON.parse(r.stdout).hash
}

export function readRecord() {
  return JSON.parse(readFileSync(RECORD, "utf8"))
}

export function writeRecord(record) {
  writeFileSync(RECORD, JSON.stringify(record, null, 2) + "\n")
}

/**
 * 업데이트를 내면 안 되는 까닭 목록(빈 배열이면 내도 됨)
 * @param {Record<string, {platform: string, fingerprint: string, buildId: string}>} record
 * @param {(platform: string) => string} current 플랫폼 → 지금 지문
 */
export function staleBuilds(record, current) {
  const problems = []
  const now = {}
  for (const [profile, platform] of Object.entries(PROFILES)) {
    const b = record[profile]
    if (!b) {
      problems.push(
        `${profile}: 기록된 빌드가 없습니다 — pnpm eas:build ${profile}`
      )
      continue
    }
    if (b.platform !== platform)
      problems.push(`${profile}: 플랫폼 ${b.platform} · 기대 ${platform}`)
    now[platform] ??= current(platform)
    if (b.fingerprint !== now[platform])
      problems.push(
        `${profile}: 네이티브가 빌드 ${b.buildId}(지문 ${b.fingerprint.slice(0, 10)})와 다릅니다(지금 ${now[platform].slice(0, 10)}) — 업데이트를 내면 그 빌드에서 죽고 옛 묶음으로 되돌아갑니다. pnpm eas:build ${profile} → 기록 커밋 뒤 업데이트`
      )
  }
  for (const profile of Object.keys(record))
    if (!(profile in PROFILES)) problems.push(`${profile}: 없는 빌드 프로필`)
  return problems
}
