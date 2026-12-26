import { describe, expect, it } from "vitest"
import { isSettled } from "./tour.ts"

describe("D-108 멈춤 판정 — 화면 밖 짚은 곳은 그대로로 세지 않음", () => {
  const base = {
    found: true,
    visible: true,
    now: 1000,
    rawSince: 0,
    foundAt: 0,
  }
  it("보이고 150ms 그대로면 멈춤", () => {
    expect(isSettled(base, 150, 1500)).toBe(true)
    expect(isSettled({ ...base, rawSince: 900 }, 150, 1500)).toBe(false)
  })
  it("화면 밖(스크롤로 데려오는 중)이면 그대로여도 멈추지 않음 — 찾은 뒤 1500ms에야", () => {
    expect(isSettled({ ...base, visible: false }, 150, 1500)).toBe(false)
    expect(isSettled({ ...base, visible: false, now: 1500 }, 150, 1500)).toBe(
      true
    )
  })
  it("단계를 연 지 오래여도 찾은 때부터 잼", () => {
    expect(isSettled({ ...base, foundAt: 950 }, 150, 1500)).toBe(false)
  })
  it("찾지 못했으면 멈추지 않음", () => {
    expect(isSettled({ ...base, found: false }, 150, 1500)).toBe(false)
    expect(isSettled({ ...base, foundAt: undefined }, 150, 1500)).toBe(false)
  })
})
