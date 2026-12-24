// 서버 상태 줄의 갈래(화면 정리 H-1 상태 — 확인 중 · 깨우는 중 · 준비됨 · 닿지 않음)
import { describe, expect, it } from "vitest"
import { GIVE_UP_MS, phaseOf, WAKING_AFTER_MS } from "./server.ts"

describe("phaseOf", () => {
  it("답이 오기 전 — 짧으면 확인 중, 길어지면 깨우는 중", () => {
    expect(phaseOf("pending", 0)).toBe("checking")
    expect(phaseOf("pending", WAKING_AFTER_MS - 1)).toBe("checking")
    expect(phaseOf("pending", WAKING_AFTER_MS)).toBe("waking")
  })
  it("오래 걸려도 답이 오면 준비됨", () => {
    expect(phaseOf("ok", GIVE_UP_MS + 5_000)).toBe("ready")
  })
  it("실패하거나 한도를 넘기면 닿지 않음", () => {
    expect(phaseOf("failed", 10)).toBe("unreachable")
    expect(phaseOf("pending", GIVE_UP_MS)).toBe("unreachable")
  })
})
