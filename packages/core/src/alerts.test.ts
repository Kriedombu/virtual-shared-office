// 판정 표 15 MB-30 · MB-33 · MB-37의 규칙 몫 — 앱이 받은 값으로 만드는 이상 알림(AlertBook)
// 시계 · 타이머 · ID를 손으로 넘긴다(가짜 시계). epoch ms만 쓴다(pnpm test는 시간대 셋)
import { describe, expect, test } from "vitest"
import { AlertBook, deviceStale, type AlertDevice } from "./alerts.ts"
import { AnomalyLog, type AnomalyDeps } from "./anomalies.ts"
import type { Device, DeviceValues } from "./domain.ts"
import { ANOMALY_KEEP } from "./thresholds.ts"
import { DEVICE_STALE_MS } from "./values.ts"

function clock() {
  let now = 0
  let ids = 0
  let order = 0
  const due: { at: number; n: number; fn: () => void }[] = []
  const deps: AnomalyDeps = {
    now: () => now,
    after: (ms, fn) => due.push({ at: now + ms, n: order++, fn }),
    newId: () => `id-${++ids}`,
  }
  const to = (at: number) => {
    for (;;) {
      const next = due
        .filter((d) => d.at <= at)
        .sort((a, b) => a.at - b.at || a.n - b.n)[0]
      if (next === undefined) break
      due.splice(due.indexOf(next), 1)
      now = next.at
      next.fn()
    }
    now = at
  }
  return { deps, to }
}

const device = (id: string, kind: Device["kind"], roomId?: string): Device => ({
  id,
  kind,
  floorId: "f",
  zoneId: "z",
  ...(roomId === undefined ? {} : { roomId }),
  shared: roomId === undefined,
  demo: false,
})
const env = device("env-1", "envSensor", "room-a")
const light = device("light-1", "light", "room-a")
const envValues = (pm25: number): DeviceValues => ({
  kind: "envSensor",
  pm25,
  humidity: 50,
  temperature: 22,
})
const lightOn: DeviceValues = { kind: "light", power: "on" }

describe("MB-30 웹과 같은 판정", () => {
  test("MB-30 끊김은 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음 — 경계 값은 끊김이 아님", () => {
    expect(deviceStale(1000, 1000 + DEVICE_STALE_MS)).toBe(false)
    expect(deviceStale(1000, 1001 + DEVICE_STALE_MS)).toBe(true)
    expect(deviceStale(undefined, 1000)).toBe(true)
    expect(deviceStale(1000, undefined)).toBe(true)
  })

  test("MB-30 기준 지표 줄은 같은 보고를 받은 AnomalyLog와 같음(서버 · 웹 로컬 시뮬레이션과 한 규칙)", () => {
    const a = clock()
    const b = clock()
    const book = new AlertBook(a.deps)
    const log = new AnomalyLog(b.deps)
    const reports = [10, 90, 95, 20, 20, 120, 10]
    reports.forEach((pm25, i) => {
      const at = 1000 * (i + 1) * 10
      a.to(at)
      b.to(at)
      book.observe({
        devices: [{ device: env, values: envValues(pm25), reportAt: at }],
        rooms: [],
        local: false,
      })
      log.observe(env, envValues(pm25), at)
    })
    const metric = book.list().filter((x) => x.kind === "metric")
    expect(
      metric.map((x) => [
        x.metric,
        x.startedAt,
        x.worstValue,
        x.repeats,
        x.resolvedAt,
      ])
    ).toEqual(
      log
        .list()
        .map((x) => [
          x.metric,
          x.startedAt,
          x.worstValue,
          x.repeats,
          x.resolvedAt,
        ])
    )
    expect(metric.length).toBeGreaterThan(0)
  })

  test("MB-56 같은 데이터를 두 번 넣어도 같은 결과(새 보고만 넣음)", () => {
    const a = clock()
    const book = new AlertBook(a.deps)
    const input = {
      devices: [{ device: env, values: envValues(90), reportAt: 5000 }],
      rooms: [],
      local: false,
    }
    book.observe(input)
    const once = book.list()
    book.observe(input)
    expect(book.list()).toEqual(once)
  })
})

describe("끊김 · 재실 알 수 없음", () => {
  const at = (envAt: number | undefined, lightAt: number): AlertDevice[] => [
    { device: env, values: envValues(10), reportAt: envAt },
    { device: light, values: lightOn, reportAt: lightAt },
  ]

  test("MB-32 끊긴 기기는 열린 줄 하나 · 다시 보고하면 해소(해소 시각 = 그때 가장 늦은 보고)", () => {
    const { deps } = clock()
    const book = new AlertBook(deps)
    book.observe({ devices: at(1000, 1000), rooms: [], local: false })
    expect(book.list()).toEqual([])
    book.observe({ devices: at(1000, 7000), rooms: [], local: false })
    book.observe({ devices: at(1000, 8000), rooms: [], local: false })
    const open = book.list()
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({
      kind: "stale",
      deviceId: "env-1",
      roomId: "room-a",
      startedAt: 7000,
      resolvedAt: null,
    })
    book.observe({ devices: at(9000, 9000), rooms: [], local: false })
    expect(book.list()[0]).toMatchObject({ kind: "stale", resolvedAt: 9000 })
  })

  test("MB-33 재실 「알 수 없음」은 알림(0명이 아님) · 마지막 정상 보고를 함께", () => {
    const { deps } = clock()
    const book = new AlertBook(deps)
    const devices = at(4000, 4000)
    book.observe({
      devices,
      rooms: [{ roomId: "room-c", view: "absent", lastOkAt: 3000 }],
      local: false,
    })
    expect(book.list()).toEqual([])
    book.observe({
      devices,
      rooms: [{ roomId: "room-c", view: "unknown", lastOkAt: 3000 }],
      local: false,
    })
    expect(book.list()).toEqual([
      expect.objectContaining({
        kind: "occupancyUnknown",
        roomId: "room-c",
        deviceId: null,
        lastOkAt: 3000,
        startedAt: 4000,
      }),
    ])
  })

  test("MB-36 로컬 시뮬레이션 중에 생긴 알림은 local", () => {
    const { deps } = clock()
    const book = new AlertBook(deps)
    book.observe({
      devices: [{ device: env, values: envValues(90), reportAt: 1000 }],
      rooms: [{ roomId: "room-c", view: "unknown", lastOkAt: null }],
      local: true,
    })
    expect(book.list().map((x) => [x.kind, x.local])).toEqual([
      ["metric", true],
      ["occupancyUnknown", true],
    ])
  })
})

test(`MB-37 합쳐 ${ANOMALY_KEEP}건 — 넘으면 가장 오래 전에 해소된 줄부터 버림 · 열린 줄은 남음`, () => {
  const { deps } = clock()
  const book = new AlertBook(deps)
  // 재실 알 수 없음을 켰다 껐다 — 해소된 줄이 쌓임
  for (let i = 0; i < ANOMALY_KEEP + 10; i += 1)
    for (const view of ["unknown", "absent"] as const)
      book.observe({
        devices: [
          {
            device: light,
            values: lightOn,
            reportAt: i * 2 + (view === "unknown" ? 0 : 1),
          },
        ],
        rooms: [{ roomId: "room-c", view, lastOkAt: null }],
        local: false,
      })
  book.observe({
    devices: [{ device: light, values: lightOn, reportAt: 100_000 }],
    rooms: [{ roomId: "room-c", view: "unknown", lastOkAt: null }],
    local: false,
  })
  const list = book.list()
  expect(list).toHaveLength(ANOMALY_KEEP)
  expect(list[0]).toMatchObject({ resolvedAt: null, startedAt: 100_000 })
  // 남은 해소된 줄은 가장 새것들
  expect(list.slice(1).every((x) => x.resolvedAt !== null)).toBe(true)
  const oldest = Math.min(...list.slice(1).map((x) => x.resolvedAt!))
  expect(oldest).toBe((ANOMALY_KEEP + 10 - (ANOMALY_KEEP - 1)) * 2 + 1)
})
