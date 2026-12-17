// 판정 표 04 — R-28 브라우저 안 시뮬레이터(./sim)가 core ./sim 계산을 쓴다 · 같은 시드 같은 결과
import { acceptReport, type DeviceState, type DeviceValues } from "@vso/core"
import {
  createRng,
  createSimDevice,
  deliverCommand,
  evolveValues,
  reportValues,
} from "@vso/core/sim"
import { describe, expect, test } from "vitest"
import type { OfficeData } from "./client.ts"
import type { DeviceEntry } from "./protocol.ts"
import { createLocalSimulator, LOCAL_GENERATION } from "./sim.ts"

const VALUES: [string, DeviceValues][] = [
  ["L1", { kind: "light", power: "off" }],
  ["H1", { kind: "hvac", power: "on", setpoint: 22, temperature: 25 }],
  ["O1", { kind: "outlet", power: "on", watts: 60 }],
  ["E1", { kind: "envSensor", temperature: 23, humidity: 40, pm25: 12 }],
  ["Q1", { kind: "occupancySensor", count: 3 }],
]

function base(): OfficeData {
  const devices = new Map<string, DeviceEntry>(
    VALUES.map(([id, values]) => [
      id,
      {
        id,
        kind: values.kind,
        floorId: "f1",
        zoneId: "z1",
        shared: true,
        demo: false,
        state: {
          values,
          stateVersion: 7,
          reportSeq: 7,
          appliedSeq: 0,
          lastReportAt: "2026-12-17T09:00:00+09:00",
        },
        fault: null,
      },
    ])
  )
  return {
    generation: "g1",
    startedAt: "2026-12-17T09:00:00+09:00",
    seedVersion: 1,
    site: null,
    floor: null,
    zones: [],
    devices,
    rooms: new Map(),
    reservations: new Map(),
  }
}

const T = Date.UTC(2026, 11, 17, 0, 0, 0)
const valuesOf = (d: OfficeData) =>
  [...d.devices.values()].map((e) => [
    e.id,
    e.state?.values,
    e.state?.stateVersion,
  ])

describe("브라우저 안 시뮬레이터", () => {
  test("R-28 같은 시드 · 같은 처음 데이터면 같은 결과 · core 계산과 같음", () => {
    const run = (seed: number) => {
      const sim = createLocalSimulator({ seed })
      sim.start(base(), T)
      let d: OfficeData | undefined
      for (let i = 1; i <= 20; i += 1) d = sim.tick(T + i * 1000)
      return d!
    }
    const a = run(42)
    const b = run(42)
    expect(valuesOf(a)).toEqual(valuesOf(b))
    expect(valuesOf(run(43))).not.toEqual(valuesOf(a))
    expect(a.generation).toBe(LOCAL_GENERATION)

    // 같은 계산을 core 함수로 직접 — 따로 짠 계산이 없으면 같다
    const rng = createRng(42)
    const sims = new Map(
      VALUES.map(([id, v]) => {
        const r = reportValues(createSimDevice(id, LOCAL_GENERATION, v), v, T)
        return [id, r] as const
      })
    )
    const states = new Map<string, DeviceState>()
    const accept = (r: ReturnType<typeof reportValues>, at: number) => {
      const v = acceptReport(
        states.get(r.report.deviceId),
        r.report,
        LOCAL_GENERATION,
        at
      )
      if (v.accepted) states.set(r.report.deviceId, v.state)
    }
    for (const r of sims.values()) accept(r, T)
    const devs = new Map([...sims].map(([id, r]) => [id, r.device]))
    for (let i = 1; i <= 20; i += 1) {
      for (const [id, dev] of devs) {
        const values = evolveValues(dev.values, rng, () =>
          dev.values.kind === "occupancySensor" ? dev.values.count : 0
        )
        const r = reportValues(dev, values, T + i * 1000)
        devs.set(id, r.device)
        accept(r, T + i * 1000)
      }
    }
    expect(valuesOf(a)).toEqual(
      VALUES.map(([id]) => [
        id,
        states.get(id)?.values,
        states.get(id)?.stateVersion,
      ])
    )
  })

  test("R-28 명령은 core 접수 · 기기 처리(deliverCommand)로 — 접수 · 응답 · 반영 확인 사건", () => {
    const sim = createLocalSimulator()
    sim.start(base(), T)
    const out = sim.command({
      commandId: "x1",
      deviceId: "L1",
      target: { power: "on" },
      now: T + 5,
    })
    expect(out?.events.map((e) => e.type)).toEqual([
      "accepted",
      "response",
      "report",
    ])
    expect(out?.data.devices.get("L1")?.state?.values).toEqual({
      kind: "light",
      power: "on",
    })
    // core deliverCommand로 직접 계산한 것과 같다(순번 1 · 적용 순번 1)
    const direct = deliverCommand(
      createSimDevice("L1", LOCAL_GENERATION, { kind: "light", power: "off" }),
      {
        commandId: "x1",
        deviceId: "L1",
        seq: 1,
        generation: LOCAL_GENERATION,
        target: { power: "on" },
      },
      T + 5
    )
    expect(out?.data.devices.get("L1")?.state?.appliedSeq).toBe(
      direct.device.appliedSeq
    )
    expect(out?.events[2]).toMatchObject({ type: "report", appliedSeq: 1 })
    // 받을 수 없는 목표 — core 접수가 거절
    const bad = sim.command({
      commandId: "x2",
      deviceId: "E1",
      target: { power: "on" },
      now: T + 6,
    })
    expect(bad?.events).toEqual([
      { type: "rejected", at: T + 6, reason: "INVALID_TARGET" },
    ])
    expect(
      sim.command({
        commandId: "x3",
        deviceId: "nope",
        target: { power: "on" },
        now: T,
      })
    ).toBeUndefined()
  })
})
