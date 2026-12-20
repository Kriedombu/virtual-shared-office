// 판정 표 15 MB-56 — 글 꼴(같은 입력 같은 결과 · 휴대폰 시간대 · ICU에 기대지 않음)
import { describe, expect, test } from "vitest"
import { messages } from "../messages.ts"
import { T0, VALUES, office } from "../testing/office.ts"
import {
  clockText,
  deviceName,
  metricValueText,
  msClock,
  msHourMinute,
  placeName,
  valueText,
} from "./format.ts"

describe("글 꼴", () => {
  test("MB-56 시각은 한국 시간(휴대폰 시간대 · ICU에 기대지 않음)", () => {
    expect(msClock(T0)).toBe("14:03:12")
    expect(msHourMinute(T0)).toBe("14:03")
    expect(clockText("2026-12-18T09:00:01+09:00")).toBe("09:00:01")
    expect(clockText(null)).toBeNull()
  })

  test("MB-22 지표 값 — 미세먼지 · 전력은 정수 · 온도 · 습도는 소수 한 자리 · 천 단위 쉼표", () => {
    expect(metricValueText("outletWatts", 1234.6)).toBe("1,235")
    expect(metricValueText("temperature", 23.25)).toBe("23.3")
    expect(metricValueText("temperature", 23)).toBe("23")
    expect(metricValueText("humidity", -4.04)).toBe("-4")
  })

  test("MB-22 · MB-32 기기 이름 = 자리 + 종류 + 번호 · 방 밖은 라운지", () => {
    const data = office()
    expect(deviceName(data.devices.get("room-a-light-1")!, data)).toBe(
      messages.deviceName("Room A", messages.kinds.light, 1)
    )
    expect(deviceName(data.devices.get("room-a-hvac")!, data)).toBe(
      messages.deviceName("Room A", messages.kinds.hvac, undefined)
    )
    expect(placeName(undefined, data)).toBe(messages.lounge)
    // 모르는 방은 내부 ID가 아니라 「회의실」(다시 맞추는 동안 — 검증기록 16 §6)
    expect(placeName("room-z", data)).toBe(messages.unknownRoom)
  })

  test("MB-22 값 한 줄 — 재실 센서는 있음 · 없음", () => {
    expect(valueText(VALUES.occupancySensor)).toBe(messages.occupancy.absent)
    expect(valueText({ kind: "occupancySensor", count: 2 })).toBe(
      messages.occupancy.present
    )
    expect(valueText(VALUES.light)).toBe(messages.control.reported.off)
  })
})
