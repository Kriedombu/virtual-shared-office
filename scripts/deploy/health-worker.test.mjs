// 헬스체크 Worker(D-080)의 시험 — 설정(예약 14분 · 서버 주소 = targets · 바깥 주소 없음)과 Worker의 부르기 · 다시 부르기 · 실패
import assert from "node:assert/strict"
import { test } from "node:test"

import { readConfig } from "./cloudflare.mjs"
import { PATH, ping, TRIES } from "./health-worker/ping.mjs"
import worker from "./health-worker/worker.mjs"
import { SERVER_URL } from "./targets.mjs"

test("D-080 시작 모듈은 기본 export 하나만(Workers가 이름 붙은 export를 진입점으로 읽음)", async () => {
  const mod = await import("./health-worker/worker.mjs")
  assert.deepEqual(Object.keys(mod), ["default"])
})

test("D-080 설정 — 예약 */14 하나 · SERVER_URL = targets · workers.dev · 미리 보기 주소 끔", () => {
  const c = readConfig()
  assert.deepEqual(c.triggers.crons, ["*/14 * * * *"])
  assert.equal(c.vars.SERVER_URL, SERVER_URL)
  assert.equal(c.workers_dev, false)
  assert.equal(c.preview_urls, false)
  assert.equal(c.main, "worker.mjs")
})

test("D-080 한 차례 — 공개 서버의 /api/demo-accounts를 부르고 200이면 끝 · 한 줄 기록", async () => {
  const calls = []
  const logs = []
  const status = await ping(
    { SERVER_URL },
    {
      fetchFn: async (url) => {
        calls.push(url)
        return new Response("[]", { status: 200 })
      },
      log: (l) => logs.push(JSON.parse(l)),
    }
  )
  assert.equal(status, 200)
  assert.deepEqual(calls, [`${SERVER_URL}${PATH}`])
  assert.equal(logs[0].status, 200)
})

test("D-080 깨어나는 중(오류 · 503)이면 다시 부름 · 끝까지 아니면 던짐 · 바깥 fetch는 404 · scheduled는 waitUntil로", async () => {
  let n = 0
  const ok = await ping(
    { SERVER_URL },
    {
      fetchFn: async () => {
        n += 1
        if (n === 1) throw new TypeError("network")
        return new Response("", { status: 200 })
      },
      log: () => {},
    }
  )
  assert.equal(ok, 200)
  assert.equal(n, 2)

  let m = 0
  await assert.rejects(
    ping(
      { SERVER_URL },
      {
        fetchFn: async () => {
          m += 1
          return new Response("", { status: 503 })
        },
        log: () => {},
      }
    ),
    /200이 아님/
  )
  assert.equal(m, TRIES)

  assert.equal((await worker.fetch()).status, 404)
  const waited = []
  const real = globalThis.fetch
  globalThis.fetch = async () => new Response("", { status: 200 })
  try {
    await worker.scheduled(
      {},
      { SERVER_URL },
      { waitUntil: (p) => waited.push(p) }
    )
    assert.equal(waited.length, 1)
    assert.equal(await waited[0], 200)
  } finally {
    globalThis.fetch = real
  }
})
