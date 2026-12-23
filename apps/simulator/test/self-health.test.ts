// [추가] 공개 서버 스스로 헬스체크(D-078) — 켜는 조건 · 주기 14분 · 부르는 주소 · 실패해도 던지지 않음 · 멈춤
import { describe, expect, test } from "vitest"

import {
  SELF_HEALTH_MS,
  selfHealthTarget,
  startSelfHealth,
} from "../src/self-health.ts"

const ON = {
  SELF_HEALTH: "1",
  RENDER_EXTERNAL_URL: "https://example.onrender.com",
}

function fakeTimers() {
  const ticks: { fn: () => void; ms: number }[] = []
  let cleared = 0
  return {
    ticks,
    cleared: () => cleared,
    timers: {
      setInterval: (fn: () => void, ms: number) => {
        ticks.push({ fn, ms })
        return ticks.length
      },
      clearInterval: () => {
        cleared += 1
      },
    },
  }
}

describe("D-078 스스로 헬스체크", () => {
  test("켜는 조건 — SELF_HEALTH=1 + RENDER_EXTERNAL_URL일 때만 · 공개 주소의 /api/demo-accounts", () => {
    expect(selfHealthTarget({})).toBeUndefined()
    expect(selfHealthTarget({ SELF_HEALTH: "1" })).toBeUndefined()
    expect(
      selfHealthTarget({ RENDER_EXTERNAL_URL: ON.RENDER_EXTERNAL_URL })
    ).toBeUndefined()
    expect(selfHealthTarget({ ...ON, SELF_HEALTH: "0" })).toBeUndefined()
    expect(selfHealthTarget(ON)).toBe(
      "https://example.onrender.com/api/demo-accounts"
    )
    expect(() => selfHealthTarget({ ...ON, SELF_HEALTH: "yes" })).toThrow(
      /SELF_HEALTH/
    )
  })

  test("주기는 14분(Render 무료가 잠드는 15분보다 짧게) · 차례마다 한 번 부름 · 상태를 한 줄 기록", async () => {
    expect(SELF_HEALTH_MS).toBe(14 * 60 * 1000)
    const t = fakeTimers()
    const calls: string[] = []
    const logs: [string, Record<string, unknown>][] = []
    startSelfHealth({
      env: ON,
      log: (e, f) => logs.push([e, f]),
      fetchFn: (async (url: string) => {
        calls.push(url)
        return new Response("[]", { status: 200 })
      }) as typeof fetch,
      timers: t.timers,
    })
    expect(t.ticks).toHaveLength(1)
    expect(t.ticks[0]?.ms).toBe(SELF_HEALTH_MS)
    t.ticks[0]?.fn()
    await expect.poll(() => logs.some(([e]) => e === "self-health")).toBe(true)
    expect(calls).toEqual(["https://example.onrender.com/api/demo-accounts"])
    expect(logs.find(([e]) => e === "self-health")?.[1].status).toBe(200)
  })

  test("부름이 실패해도 던지지 않고 기록만 · 멈추면 타이머를 지움 · 꺼져 있으면 타이머 없음", async () => {
    const t = fakeTimers()
    const logs: [string, Record<string, unknown>][] = []
    const stop = startSelfHealth({
      env: ON,
      log: (e, f) => logs.push([e, f]),
      fetchFn: (async () => {
        throw new TypeError("fetch failed")
      }) as typeof fetch,
      timers: t.timers,
    })
    t.ticks[0]?.fn()
    await expect.poll(() => logs.some(([e]) => e === "self-health")).toBe(true)
    expect(logs.find(([e]) => e === "self-health")?.[1].error).toBe("TypeError")
    stop()
    expect(t.cleared()).toBe(1)

    const off = fakeTimers()
    startSelfHealth({ env: {}, log: () => {}, timers: off.timers })
    expect(off.ticks).toHaveLength(0)
  })
})
