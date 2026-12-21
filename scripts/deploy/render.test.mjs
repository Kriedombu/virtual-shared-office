// Render 배포 — 서비스 고르기 시험(합성 목록 · CLI · 망을 부르지 않음)
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

import { PROBES, pickService, serviceOf } from "./render.mjs"
import { RENDER_SERVICE } from "./targets.mjs"

test("두 꼴(감싼 · 평평한)에서 이름 · ID를 읽는다", () => {
  assert.deepEqual(serviceOf({ service: { id: "srv-a", name: "x" } }), {
    id: "srv-a",
    name: "x",
  })
  assert.deepEqual(serviceOf({ id: "srv-b", name: "y" }), {
    id: "srv-b",
    name: "y",
  })
})

test("이름이 맞는 서비스가 하나일 때만 ID — 없거나 둘이면 null(엉뚱한 서비스에 올리지 않음)", () => {
  const one = [
    { service: { id: "srv-1", name: RENDER_SERVICE } },
    { service: { id: "srv-2", name: "other" } },
  ]
  assert.equal(pickService(one, RENDER_SERVICE), "srv-1")
  assert.equal(
    pickService([{ service: { id: "srv-2", name: "other" } }], RENDER_SERVICE),
    null
  )
  assert.equal(
    pickService(
      [...one, { id: "srv-3", name: RENDER_SERVICE }],
      RENDER_SERVICE
    ),
    null
  )
})

test("render.yaml의 서비스 이름 = targets RENDER_SERVICE · 자동 배포 꺼짐", () => {
  const yaml = readFileSync(
    new URL("../../render.yaml", import.meta.url),
    "utf8"
  )
  assert.match(yaml, new RegExp(`name:\\s*${RENDER_SERVICE}\\b`))
  assert.match(yaml, /autoDeployTrigger:\s*"off"/)
})

test("배포 뒤 확인 경로는 인증이 필요한 새 API 둘", () => {
  assert.deepEqual(PROBES, ["/api/rules", "/api/suggestions"])
})

test("직접 부르면 본문이 돈다 — render CLI가 없는 PATH면 「멈춤」 · 종료 1(한글 경로에서 진입 검사가 늘 거짓이던 꼴)", () => {
  const home = mkdtempSync(join(tmpdir(), "vso-render-test-"))
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./render.mjs", import.meta.url))],
    {
      encoding: "utf8",
      env: {
        PATH: dirname(process.execPath),
        HOME: home,
        GATE_NOTIFY: join(home, "none"),
      },
    }
  )
  assert.equal(run.status, 1)
  assert.match(run.stdout, /멈춤: render CLI가 없습니다/)
})
