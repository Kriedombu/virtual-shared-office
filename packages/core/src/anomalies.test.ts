// 판정 표 03 S-61-S-65의 규칙 몫 — core 이상 기록(AnomalyLog). 서버 통합 줄은 apps/simulator test/anomalies.test.ts
// 시계 · 타이머 · ID를 손으로 넘긴다(가짜 시계 — 때가 된 타이머를 시각 차례대로 돌림). 시간대와 상관없는 epoch ms만 쓴다(pnpm test는 시간대 셋)
import { describe, expect, test } from "vitest"
import { AnomalyLog, type AnomalyAck } from "./anomalies.ts"
import type { Device, DeviceValues } from "./domain.ts"
import { ANOMALY_KEEP, ANOMALY_RESOLVE_WAIT_MS } from "./thresholds.ts"
import { DEVICE_STALE_MS } from "./values.ts"

/** 가짜 시계 + 타이머 + 차례 ID — 같은 입력이면 같은 결과 */
function harness() {
  let now = 0
  let ids = 0
  const due: { at: number; n: number; fn: () => void }[] = []
  let order = 0
  const log = new AnomalyLog({
    now: () => now,
    after: (ms, fn) => due.push({ at: now + ms, n: order++, fn }),
    newId: () => `id-${++ids}`,
  })
  /** 시계를 감는다 — 그 사이 때가 된 타이머를 시각 · 건 차례대로 */
  const advance = (ms: number) => {
    const end = now + ms
    for (;;) {
      const next = due
        .filter((d) => d.at <= end)
        .sort((a, b) => a.at - b.at || a.n - b.n)[0]
      if (next === undefined) break
      due.splice(due.indexOf(next), 1)
      now = next.at
      next.fn()
    }
    now = end
  }
  return { log, advance, at: () => now }
}

const env: Device = {
  id: "env-1",
  kind: "envSensor",
  floorId: "f",
  zoneId: "z",
  roomId: "room-a",
  shared: false,
  demo: false,
}
const outlet = (i: number): Device => ({
  id: `o-${i}`,
  kind: "outlet",
  floorId: "f",
  zoneId: "z",
  shared: true,
  demo: false,
})
const envValues = (pm25: number): DeviceValues => ({
  kind: "envSensor",
  pm25,
  humidity: 50,
  temperature: 22,
})
const watts = (w: number): DeviceValues => ({
  kind: "outlet",
  power: "on",
  watts: w,
})

describe("이상 기록 규칙(core)", () => {
  test("S-61 기준을 넘을 때만 줄 — 경계 값은 줄 없음 · 기준을 보지 않는 기기는 줄 없음 · 공용 기기의 방은 null", () => {
    const { log, at } = harness()
    log.observe(env, envValues(50), at())
    log.observe(
      { ...env, id: "light-1", kind: "light" },
      { kind: "light", power: "on" },
      at()
    )
    expect(log.list()).toEqual([])
    log.observe(env, envValues(82), at())
    log.observe(outlet(1), watts(200), at())
    const rows = log.list()
    expect(rows.map((r) => [r.deviceId, r.metric, r.side, r.limit])).toEqual([
      ["o-1", "outletWatts", "high", 150],
      ["env-1", "pm25", "high", 50],
    ])
    expect(rows.find((r) => r.deviceId === "o-1")?.roomId).toBeNull()
    expect(rows.find((r) => r.deviceId === "env-1")?.roomId).toBe("room-a")
  })

  test("S-62 같은 기기 · 같은 지표는 해소될 때까지 한 줄 — 돌아왔다 다시 넘으면 repeats +1 · 가장 나쁜 값", () => {
    const { log, advance, at } = harness()
    log.observe(env, envValues(82), at())
    advance(1_000)
    log.observe(env, envValues(40), at())
    advance(1_000)
    log.observe(env, envValues(95), at())
    advance(1_000)
    log.observe(env, envValues(70), at())
    const rows = log.list()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      repeats: 1,
      worstValue: 95,
      backInRangeAt: null,
      resolvedAt: null,
    })
  })

  test("S-62 해소 대기 30초 — 대기 안에는 열린 채 · 지나면 해소 · 해소 시각은 돌아온 때", () => {
    const { log, advance, at } = harness()
    log.observe(env, envValues(82), at())
    advance(1_000)
    log.observe(env, envValues(30), at())
    const back = at()
    // 끊기지 않게 1초마다 보고하며 대기 바로 앞까지
    for (let t = 1_000; t < ANOMALY_RESOLVE_WAIT_MS; t += 1_000) {
      advance(1_000)
      log.observe(env, envValues(30), at())
    }
    advance(ANOMALY_RESOLVE_WAIT_MS - (at() - back) - 1)
    expect(log.list()[0]?.resolvedAt).toBeNull()
    expect(log.list()[0]?.backInRangeAt).toBe(back)
    advance(1)
    expect(log.list()[0]?.resolvedAt).toBe(back)
    // 해소 뒤 다시 넘으면 새 줄(같은 기기 · 같은 지표)
    log.observe(env, envValues(82), at())
    expect(log.list().map((r) => r.resolvedAt === null)).toEqual([true, false])
  })

  test("S-62 대기 끝에 마지막 보고가 끊김보다 오래면 열린 채 · 끊김 뒤 처음 보고는 대기를 새로 시작", () => {
    const { log, advance, at } = harness()
    log.observe(env, envValues(82), at())
    advance(1_000)
    log.observe(env, envValues(30), at())
    advance(ANOMALY_RESOLVE_WAIT_MS)
    // 돌아온 뒤 보고가 없었음 → 해소로 치지 않음
    expect(log.list()[0]?.resolvedAt).toBeNull()
    advance(DEVICE_STALE_MS)
    log.observe(env, envValues(30), at())
    const again = at()
    expect(log.list()[0]?.backInRangeAt).toBe(again)
    for (let t = 0; t < ANOMALY_RESOLVE_WAIT_MS; t += 1_000) {
      advance(1_000)
      log.observe(env, envValues(30), at())
    }
    expect(log.list()[0]?.resolvedAt).toBe(again)
  })

  test("S-63 확인은 처음 것만 남기고 열린 줄은 열린 채 · 없는 ID는 undefined", () => {
    const { log, at } = harness()
    log.observe(env, envValues(82), at())
    const id = log.list()[0]!.id
    const first: AnomalyAck = {
      userId: "demo-admin",
      name: "관리자",
      role: "admin",
      at: 5,
    }
    log.ack(id, first)
    const row = log.ack(id, {
      userId: "demo-operator",
      name: "운영자",
      role: "operator",
      at: 9,
    })
    expect(row?.ack).toEqual(first)
    expect(row?.resolvedAt).toBeNull()
    expect(log.ack("id-none", first)).toBeUndefined()
  })

  test("S-64 보관 200건 — 넘으면 가장 오래 전에 해소된 줄부터 · 열린 줄은 버리지 않음", () => {
    const { log, advance, at } = harness()
    log.observe(outlet(0), watts(200), at())
    const resolveOne = (i: number) => {
      advance(1_000)
      log.observe(outlet(i), watts(200), at())
      log.observe(outlet(i), watts(60), at())
      for (let t = 0; t < ANOMALY_RESOLVE_WAIT_MS; t += 1_000) {
        advance(1_000)
        log.observe(outlet(i), watts(60), at())
      }
    }
    for (let i = 1; i < ANOMALY_KEEP; i += 1) resolveOne(i)
    expect(log.list()).toHaveLength(ANOMALY_KEEP)
    advance(1_000)
    log.observe(outlet(500), watts(200), at())
    const ids = log.list().map((r) => r.deviceId)
    expect(ids).toHaveLength(ANOMALY_KEEP)
    expect(ids).toContain("o-0")
    expect(ids).not.toContain("o-1")
    expect(ids).toContain("o-2")
  })

  test("S-65 차례 — 열린 줄(시작 새것 먼저) → 해소된 줄(해소 새것 먼저) · 같은 때는 만든 차례 뒤것 먼저", () => {
    const { log, advance, at } = harness()
    log.observe(outlet(1), watts(200), at())
    log.observe(outlet(2), watts(200), at())
    advance(1_000)
    log.observe(outlet(3), watts(200), at())
    log.observe(outlet(1), watts(60), at())
    for (let t = 0; t < ANOMALY_RESOLVE_WAIT_MS; t += 1_000) {
      advance(1_000)
      log.observe(outlet(1), watts(60), at())
    }
    expect(log.list().map((r) => r.deviceId)).toEqual(["o-3", "o-2", "o-1"])
    expect(log.list()[2]?.resolvedAt).not.toBeNull()
  })

  test("값 · 주입 — 해소 대기 30초 · 보관 200(D-035) · ID는 넘긴 함수로 · 같은 입력이면 같은 결과", () => {
    expect([ANOMALY_RESOLVE_WAIT_MS, ANOMALY_KEEP]).toEqual([30_000, 200])
    const run = () => {
      const { log, advance, at } = harness()
      log.observe(env, envValues(82), at())
      log.observe(outlet(1), watts(300), at())
      advance(2_000)
      log.observe(env, envValues(10), at())
      return log.list().map((r) => ({ ...r }))
    }
    const a = run()
    expect(a.map((r) => r.id).sort()).toEqual(["id-1", "id-2"])
    expect(run()).toEqual(a)
  })
})
