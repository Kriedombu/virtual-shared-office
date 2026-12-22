// 판정 표 15 MB-17 — 칩 누르는 자리 40이 실기기에서도 되도록(React Native는 부모 뷰 경계 밖의 누름을 받지 않음 · 검증기록 15 §7)
import { describe, expect, test } from "vitest"
import { CHIP_TOUCH, gap } from "./theme.ts"

describe("MB-17 칩 누르는 자리", () => {
  test("칩 줄 안쪽 위아래 여백이 칩 hitSlop 이상 — 넓힌 자리가 줄 안에 듦", () => {
    expect(CHIP_TOUCH.rowPad).toBeGreaterThanOrEqual(CHIP_TOUCH.slop)
  })
  test("보이는 높이 24 + 위아래 hitSlop = 누르는 자리 40", () => {
    expect(gap["space-5"] + 2 * CHIP_TOUCH.slop).toBe(40)
  })
  test("바깥 음수 여백으로 줄의 화면 차지는 예전(안쪽 space-1)과 같음", () => {
    expect(CHIP_TOUCH.rowPad + CHIP_TOUCH.pull).toBe(gap["space-1"])
  })
})
