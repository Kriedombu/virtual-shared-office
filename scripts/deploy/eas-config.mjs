// EAS 설정 견줌 — targets.mjs의 EAS · SERVER_URL과 앱 설정(apps/mobile/app.config.ts) · apps/mobile/eas.json이 같은 값인지(판정 표 16 MS-5 · MS-6 · MS-7 · MS-14 · MS-23 · MS-29)
// 앱은 scripts를 가져다 쓰지 않으므로 값이 두 곳에 있다 — 어긋나면 배포 스크립트가 멈추고 시험(eas.test.mjs)이 빨강
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { EAS, SERVER_URL } from "./targets.mjs"
import { ROOT } from "./vercel-config.mjs"

export const MOBILE_DIR = join(ROOT, "apps/mobile")
/** 빌드 프로필 — Android 설치 파일 · iOS 시뮬레이터(사람이 정할 것 8 · 11 — 권고대로) */
export const PROFILES = {
  "apk-preview": "android",
  "ios-simulator": "ios",
}

/** eas.json */
export function readEasJson() {
  return JSON.parse(readFileSync(join(MOBILE_DIR, "eas.json"), "utf8"))
}

/** 앱 설정(app.config.ts — Node 타입 지우기로 읽음) */
export async function readAppConfig() {
  return (await import(pathToFileURL(join(MOBILE_DIR, "app.config.ts")).href))
    .default
}

/** 어긋난 것 목록(빈 배열이면 통과) */
export function easMismatches(app, eas) {
  const problems = []
  const want = (what, got, expected) => {
    if (got !== expected)
      problems.push(`${what} — ${JSON.stringify(got)} · 기대 ${expected}`)
  }
  want("app.config owner", app.owner, EAS.account)
  want(
    "app.config extra.eas.projectId",
    app.extra?.eas?.projectId,
    EAS.projectId
  )
  want(
    "app.config updates.url",
    app.updates?.url,
    `https://u.expo.dev/${EAS.projectId}`
  )
  want(
    "app.config runtimeVersion.policy",
    app.runtimeVersion?.policy,
    "sdkVersion"
  )
  want("app.config android.package", app.android?.package, EAS.appId)
  want("app.config ios.bundleIdentifier", app.ios?.bundleIdentifier, EAS.appId)
  want("eas.json cli.version", eas.cli?.version, EAS.cli)
  const names = Object.keys(eas.build ?? {}).sort()
  if (names.join(",") !== Object.keys(PROFILES).sort().join(","))
    problems.push(
      `eas.json 빌드 프로필 ${names.join(",")} · 기대 ${Object.keys(PROFILES).join(",")}`
    )
  for (const [name, platform] of Object.entries(PROFILES)) {
    const p = eas.build?.[name] ?? {}
    want(`eas.json ${name} channel`, p.channel, EAS.channel)
    want(
      `eas.json ${name} env.EXPO_PUBLIC_SERVER_URL`,
      p.env?.EXPO_PUBLIC_SERVER_URL,
      SERVER_URL
    )
    want(`eas.json ${name} distribution`, p.distribution, "internal")
    if (platform === "android")
      want(`eas.json ${name} android.buildType`, p.android?.buildType, "apk")
    else want(`eas.json ${name} ios.simulator`, p.ios?.simulator, true)
  }
  return problems
}
