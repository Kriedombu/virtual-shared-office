// 주기 보고 값 변화 — 임계값 안쪽 값은 가운데로 돌아오며 흔들리고, 밖의 값(일부러 넣은 경고)은 그대로(D-027)
import { describe, expect, test } from "vitest"
import type { DeviceValues } from "../domain.ts"
import { valueExceeds } from "../thresholds.ts"
import { evolveValues } from "./device.ts"
import { createRng } from "./faults.ts"

const DAY_S = 24 * 60 * 60

/** 시드 값 꼴(apps/simulator seed.ts의 끝값 — 가장 가장자리) */
const START: readonly DeviceValues[] = [
  { kind: "envSensor", temperature: 18.5, humidity: 40.5, pm25: 14 },
  { kind: "envSensor", temperature: 27.5, humidity: 59.5, pm25: 49 },
  { kind: "outlet", power: "on", watts: 145 },
  { kind: "outlet", power: "on", watts: 6 },
]

describe("evolveValues — 값이 저절로 임계값 밖으로 흐르지 않는다(D-027)", () => {
  test.each([1, 7, 42, 2026])(
    "시드 %i · 하루(86,400걸음) 동안 기준을 넘는 값 0",
    (seed) => {
      const rng = createRng(seed)
      for (const start of START) {
        let v = start
        for (let i = 0; i < DAY_S; i += 1) {
          v = evolveValues(v, rng, () => 0)
          expect(valueExceeds(v)).toEqual([])
        }
      }
    }
  )

  test("일부러 넣은 경고 값은 그대로 남는다(저절로 풀리지 않음)", () => {
    const rng = createRng(3)
    let v: DeviceValues = {
      kind: "envSensor",
      temperature: 31,
      humidity: 72,
      pm25: 80,
    }
    for (let i = 0; i < 600; i += 1) v = evolveValues(v, rng, () => 0)
    expect(v).toEqual({
      kind: "envSensor",
      temperature: 31,
      humidity: 72,
      pm25: 80,
    })
    let o: DeviceValues = { kind: "outlet", power: "on", watts: 200 }
    for (let i = 0; i < 600; i += 1) o = evolveValues(o, rng, () => 0)
    expect(o).toEqual({ kind: "outlet", power: "on", watts: 200 })
  })

  test("가운데로 돌아온다 — 가장자리에서 시작해도 10분 뒤 가운데 둘레", () => {
    const rng = createRng(11)
    let v: DeviceValues = {
      kind: "envSensor",
      temperature: 18.5,
      humidity: 40.5,
      pm25: 49,
    }
    for (let i = 0; i < 600; i += 1) v = evolveValues(v, rng, () => 0)
    if (v.kind !== "envSensor") throw new Error("kind")
    expect(Math.abs(v.humidity - 47)).toBeLessThan(3)
    expect(Math.abs(v.temperature - 22.5)).toBeLessThan(2)
    expect(Math.abs(v.pm25 - 12)).toBeLessThan(8)
  })
})
