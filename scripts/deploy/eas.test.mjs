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
