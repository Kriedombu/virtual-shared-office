// 판정 표 13 DR-7(D-073으로 바뀜) — 주기 요청은 헬스체크 하나만(check-wake.mjs)의 시험 · 지금 레포가 그 꼴인지
// 위반은 레포 밖 임시 폴더에 만든다(레포 파일을 바꾸지 않음)
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"

import { findWake, repoFiles } from "./check-wake.mjs"

const ROOT = resolve(import.meta.dirname, "../..")

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "vso-wake-"))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    writeFileSync(join(dir, f), text)
  }
  return findWake(dir, Object.keys(files))
}

test("DR-7 지금 레포 — 주기 요청은 헬스체크 둘뿐(D-078 · D-080)", () => {
  assert.deepEqual(findWake(ROOT, repoFiles(ROOT)), [])
})

test("DR-7 위반마다 빨강 — CI schedule · vercel crons · render cron · healthCheckPath · 깨워 두기 낱말", () => {
  const bad = fixture({
    ".github/workflows/x.yml":
      "on:\n  schedule:\n    - cron: '*/5 * * * *'\njobs: {}\n",
    "apps/web/vercel.json": JSON.stringify({
      crons: [{ path: "/api/x", schedule: "*/5 * * * *" }],
    }),
    "render.yaml":
      "services:\n  - type: cron\n    name: a\n  - type: web\n    name: b\n    healthCheckPath: /api/state\n",
    "scripts/ping.mjs": "// keep-awake every 5 minutes\n",
  })
  assert.equal(bad.length, 5, bad.join("\n"))
  assert.match(bad.join("\n"), /schedule/)
  assert.match(bad.join("\n"), /crons/)
  assert.match(bad.join("\n"), /cron 서비스/)
  assert.match(bad.join("\n"), /healthCheckPath/)
  assert.match(bad.join("\n"), /scripts\/ping\.mjs:1/)
})

test("DR-7 깨끗한 꼴은 통과 — push만 받는 CI · crons 없는 vercel.json · 웹 서비스 하나 · 문서의 낱말", () => {
  assert.deepEqual(
    fixture({
      ".github/workflows/x.yml": "on:\n  push:\njobs: {}\n",
      "apps/web/vercel.json": JSON.stringify({ rewrites: [] }),
      "render.yaml": "services:\n  - type: web\n    name: b\n",
      "docs/x.md": "keep-awake를 두지 않는다\n",
    }),
    []
  )
})

const WORKER_JSONC = `// 헬스체크
{
  "name": "x",
  "triggers": {
    "crons": ["*/14 * * * *"],
  },
}
`

test("D-080 헬스체크 Worker 꼴은 통과 — 그 설정 파일 · */14 하나 · 손으로만 부르는 CI", () => {
  assert.deepEqual(
    fixture({
      "scripts/deploy/health-worker/wrangler.jsonc": WORKER_JSONC,
      ".github/workflows/health-check.yml":
        "on:\n  workflow_dispatch:\njobs: {}\n",
    }),
    []
  )
})

test("D-080 벗어나면 빨강 — CI 예약(헬스체크 파일이어도) · 다른 wrangler 설정의 예약 · 다른 예약 · 예약 둘 · toml", () => {
  const bad = fixture({
    ".github/workflows/health-check.yml":
      "on:\n  schedule:\n    - cron: '*/14 * * * *'\njobs: {}\n",
    "apps/x/wrangler.jsonc": WORKER_JSONC,
    "apps/y/wrangler.toml": '[triggers]\ncrons = ["*/5 * * * *"]\n',
  })
  assert.equal(bad.length, 3, bad.join("\n"))
  assert.match(bad.join("\n"), /health-check\.yml: CI에 schedule/)
  assert.match(bad.join("\n"), /apps\/x\/wrangler\.jsonc: Worker 예약/)
  assert.match(bad.join("\n"), /apps\/y\/wrangler\.toml: Worker 예약/)
  for (const jsonc of [
    WORKER_JSONC.replace("*/14", "*/5"),
    WORKER_JSONC.replace('["*/14 * * * *"]', '["*/14 * * * *", "7 * * * *"]'),
  ]) {
    const got = fixture({
      "scripts/deploy/health-worker/wrangler.jsonc": jsonc,
    })
    assert.equal(got.length, 1, got.join("\n"))
    assert.match(got[0], /하나가 아님/)
  }
})

test("D-078 스스로 헬스체크 — 그 파일의 14분만 통과 · 주기가 바뀌거나 다른 서버 파일이 바깥을 부르면 빨강", () => {
  const ok = "export const SELF_HEALTH_MS = 14 * 60 * 1000\nawait fetch(u)\n"
  assert.deepEqual(fixture({ "apps/simulator/src/self-health.ts": ok }), [])
  const bad = fixture({
    "apps/simulator/src/self-health.ts":
      "export const SELF_HEALTH_MS = 5 * 60 * 1000\n",
    "apps/simulator/src/other.ts": "setInterval(() => fetch(u), 1000)\n",
  })
  assert.equal(bad.length, 2, bad.join("\n"))
  assert.match(bad.join("\n"), /14분이 아님/)
  assert.match(bad.join("\n"), /other\.ts: 서버 코드의 바깥 요청/)
})
