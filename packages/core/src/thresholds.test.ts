// 판정 표 07 W1-23 — 임계값(D-026)은 core 한 곳 · 경계 값은 정상 · 넘으면 그 내용
import { expect, test } from "vitest"
import { exceedOf, THRESHOLDS, valueExceeds } from "./thresholds.ts"
import { DEVICE_STALE_MS, REFRESH_MEDIAN_MAX_MS } from "./values.ts"

test("W1-23 승인 값(D-026) — 미세먼지 50 · 습도 40-60 · 온도 18-28 · 콘센트 150W", () => {
  expect(THRESHOLDS).toEqual({
    pm25: { max: 50 },
    humidity: { min: 40, max: 60 },
    temperature: { min: 18, max: 28 },
    outletWatts: { max: 150 },
  })
  expect(Object.isFrozen(THRESHOLDS.pm25)).toBe(true)
  // 끊김 판정 5초 · 1초 갱신 허용 폭 상한 1.2초(07 사람이 정할 것 4 · 5번)
  expect([DEVICE_STALE_MS, REFRESH_MEDIAN_MAX_MS]).toEqual([5000, 1200])
})

test("W1-23 경계 값은 정상 · 넘으면 위 · 아래와 경계", () => {
  expect(exceedOf("pm25", 50)).toBeUndefined()
  expect(exceedOf("pm25", 82)).toEqual({
    metric: "pm25",
    value: 82,
    side: "high",
    limit: 50,
  })
  expect(exceedOf("humidity", 40)).toBeUndefined()
  expect(exceedOf("humidity", 60)).toBeUndefined()
  expect(exceedOf("humidity", 39.9)?.side).toBe("low")
  expect(exceedOf("temperature", 28.1)?.limit).toBe(28)
  expect(exceedOf("temperature", 17.9)?.limit).toBe(18)
  expect(exceedOf("outletWatts", 151)?.side).toBe("high")
  expect(exceedOf("outletWatts", 150)).toBeUndefined()
})

test("W1-23 기기 값에서 — 환경 센서 셋 · 콘센트 전력만", () => {
  expect(
    valueExceeds({
      kind: "envSensor",
      temperature: 30,
      humidity: 70,
      pm25: 82,
    }).map((e) => e.metric)
  ).toEqual(["pm25", "humidity", "temperature"])
  expect(
    valueExceeds({ kind: "envSensor", temperature: 22, humidity: 45, pm25: 10 })
  ).toEqual([])
  expect(
    valueExceeds({ kind: "outlet", power: "on", watts: 200 })[0]?.metric
  ).toBe("outletWatts")
  expect(valueExceeds({ kind: "light", power: "on" })).toEqual([])
  expect(
    valueExceeds({
      kind: "hvac",
      power: "on",
      setpoint: 24,
      temperature: 35,
    })
  ).toEqual([])
})
