// 판정 표 13 DR-3 · DR-4 · DR-5 · DR-6 · DR-9 · DR-10 — 레포의 배포 설정이 한 꼴인지(node --test · 루트 `pnpm test`)
// 1. 앱마다 vercel.json = vercel-config.mjs의 꼴(정적 · SPA 되돌림 · CSP = 그 앱 csp.ts(공개 서버) · 보안 머리글 · noindex · 함수 · 크론 없음)
// 2. 세 앱의 CSP 함수가 같은 입력에 같은 글(앱끼리 가져다 쓰지 않아 옮겨 둔 사본이 갈라지지 않게)
// 3. render.yaml — 서비스 이름 · 무료 · 자동 배포 끔 · 데모 모드 · 검토 모드 끔 · 프록시 믿음 · 허용 출처 = 세 Vercel 주소 · 상태 확인 경로 없음
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

import yaml from "js-yaml"

import { DEPLOY, ORIGINS, RENDER_SERVICE, SERVER_URL } from "./targets.mjs"
import { ROOT, cspOf, expectedConfig, readConfig } from "./vercel-config.mjs"

// 앱 셋 + 모바일 웹 내보내기(판정 표 16 MS-9)
const apps = Object.keys(DEPLOY)

test("DR-4 · DR-9 · DR-10 앱마다 vercel.json = 정한 꼴(CSP는 그 앱 csp.ts · 서버 출처 = SERVER_URL)", async () => {
  for (const app of apps)
    assert.deepEqual(readConfig(app), await expectedConfig(app), app)
})

test("DR-9 세 앱 CSP 함수가 같은 입력에 같은 글", async () => {
  const fns = await Promise.all(apps.map((a) => cspOf(a)))
  for (const input of [
    {},
    { serverUrl: SERVER_URL },
    { serverUrl: "http://127.0.0.1:8787", scriptHashes: ["sha256-x"] },
    { serverUrl: "http://other.example.test" },
  ]) {
    const [first, ...rest] = fns.map((f) => f(input))
    for (const r of rest) assert.equal(r, first, JSON.stringify(input))
  }
})

test("DR-3 · DR-5 · DR-6 · DR-7 render.yaml — 서비스 하나 · 무료 · 자동 배포 끔 · 실행 설정 · 허용 출처 = 세 Vercel 주소", () => {
  const doc = yaml.load(readFileSync(join(ROOT, "render.yaml"), "utf8"))
  assert.equal(doc.services.length, 1)
  const [s] = doc.services
  assert.equal(s.name, RENDER_SERVICE)
  assert.equal(s.type, "web")
  assert.equal(s.runtime, "node")
  assert.equal(s.plan, "free")
  assert.equal(s.autoDeployTrigger, "off")
  assert.equal(s.healthCheckPath, undefined)
  const env = Object.fromEntries(s.envVars.map((e) => [e.key, e.value]))
  assert.deepEqual(env, {
    DEMO_MODE: "1",
    REVIEW_MODE: "0",
    TRUST_PROXY: "1",
    HOST: "0.0.0.0",
    // 서버 스스로 헬스체크(D-078 — apps/simulator/src/self-health.ts)
    SELF_HEALTH: "1",
    ALLOWED_ORIGINS: ORIGINS.join(","),
  })
  assert.equal(s.startCommand, "node apps/simulator/src/main.ts")
  // pnpm 판 = 레포 packageManager
  const pm = JSON.parse(
    readFileSync(join(ROOT, "package.json"), "utf8")
  ).packageManager
  assert.ok(s.buildCommand.includes(pm), pm)
  assert.equal(SERVER_URL, `https://${RENDER_SERVICE}.onrender.com`)
})
