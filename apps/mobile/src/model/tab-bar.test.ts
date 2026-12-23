import { describe, expect, it } from "vitest"
import { tabBarBottom } from "./tab-bar.ts"

describe("아래 탭 막대의 홈 표시줄 몫", () => {
  it("iOS는 안전 영역의 반 — iPhone 34 → 17 · iPad 20 → 10 · 홈 단추 기기 0 → 0", () => {
    expect(tabBarBottom("ios", 34)).toBe(17)
    expect(tabBarBottom("ios", 20)).toBe(10)
    expect(tabBarBottom("ios", 0)).toBe(0)
  })
  it("Android · 웹은 안전 영역 그대로(3버튼 내비게이션 자리)", () => {
    expect(tabBarBottom("android", 48)).toBe(48)
    expect(tabBarBottom("web", 0)).toBe(0)
  })
})
