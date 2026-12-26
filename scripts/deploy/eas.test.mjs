// EAS 설정 견줌 시험 — 레포의 app.config.ts · eas.json이 targets.mjs EAS · SERVER_URL과 같은가 + 어긋나면 빨강(합성 값)
import assert from "node:assert/strict"
import { test } from "node:test"

import { easMismatches, readAppConfig, readEasJson } from "./eas-config.mjs"

test("레포의 app.config.ts · eas.json이 targets.mjs와 같다", async () => {
  assert.deepEqual(easMismatches(await readAppConfig(), readEasJson()), [])
})

test("프로젝트 ID · 서버 주소 · 채널이 어긋나면 빨강", async () => {
  const app = structuredClone(await readAppConfig())
  const eas = readEasJson()
  app.extra.eas.projectId = "00000000-0000-0000-0000-000000000000"
  eas.build["apk-preview"].env.EXPO_PUBLIC_SERVER_URL = "https://example.test"
  eas.build["ios-simulator"].channel = "production"
  const problems = easMismatches(app, eas)
  assert.equal(problems.length, 3, problems.join("\n"))
})

// D-115 — 업데이트는 깔린 빌드의 네이티브와 맞을 때만(eas-fingerprint.mjs)
import {
  nativeFingerprint,
  readRecord,
  staleBuilds,
} from "./eas-fingerprint.mjs"

test("기록된 빌드마다 네이티브 지문이 지금 작업 트리와 같다(네이티브를 바꾸면 다시 빌드 · 기록 커밋)", () => {
  assert.deepEqual(staleBuilds(readRecord(), nativeFingerprint), [])
})

test("지문이 다르거나 기록이 빠진 빌드 프로필은 빨강(합성 값)", () => {
  const current = (p) => (p === "ios" ? "i".repeat(40) : "a".repeat(40))
  const ok = {
    "apk-preview": {
      platform: "android",
      buildId: "b1",
      fingerprint: "a".repeat(40),
    },
    "ios-simulator": {
      platform: "ios",
      buildId: "b2",
      fingerprint: "i".repeat(40),
    },
  }
  assert.deepEqual(staleBuilds(ok, current), [])
  const old = structuredClone(ok)
  old["ios-simulator"].fingerprint = "0".repeat(40)
  assert.match(
    staleBuilds(old, current).join("\n"),
    /ios-simulator: 네이티브가 빌드 b2/
  )
  const missing = structuredClone(ok)
  delete missing["apk-preview"]
  assert.match(
    staleBuilds(missing, current).join("\n"),
    /apk-preview: 기록된 빌드가 없습니다/
  )
})

test("지문은 JS만 바꾸면 그대로 · 네이티브 모듈을 빼면 바뀐다(fingerprint.config.cjs)", async () => {
  const { readFileSync, writeFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const { MOBILE_DIR } = await import("./eas-config.mjs")
  const before = nativeFingerprint("ios")
  const msg = join(MOBILE_DIR, "src", "messages.ts")
  const pkg = join(MOBILE_DIR, "package.json")
  const msgBody = readFileSync(msg, "utf8")
  const pkgBody = readFileSync(pkg, "utf8")
  try {
    writeFileSync(msg, msgBody + "\n// 지문 시험\n")
    assert.equal(nativeFingerprint("ios"), before, "JS만 바꿨는데 지문이 바뀜")
    writeFileSync(msg, msgBody)
    const json = JSON.parse(pkgBody)
    delete json.dependencies["@react-native-async-storage/async-storage"]
    writeFileSync(pkg, JSON.stringify(json, null, 2) + "\n")
    assert.notEqual(
      nativeFingerprint("ios"),
      before,
      "네이티브 모듈을 뺐는데 지문이 그대로"
    )
  } finally {
    writeFileSync(msg, msgBody)
    writeFileSync(pkg, pkgBody)
  }
})
