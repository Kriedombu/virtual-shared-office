import { describe, expect, test } from "vitest"
import type { DeviceReport, DeviceState } from "./domain.ts"
import { acceptReport, isNewerStateEvent } from "./ordering.ts"

const G = "gen-a"

const report = (reportSeq: number, generation = G): DeviceReport => ({
  deviceId: "d1",
  generation,
  reportSeq,
  appliedSeq: 0,
  values: { kind: "light", power: reportSeq % 2 === 0 ? "off" : "on" },
  createdAt: 0,
})

function accepted(seq: number): DeviceState {
  const v = acceptReport(undefined, report(seq), G, 100)
  if (!v.accepted) throw new Error("처음 보고가 거절됨")
  return v.state
}

describe("C-5 기기 보고 순번 같음 · 낮음 · 세대 다름", () => {
  test("받아들이면 상태 버전이 하나 오른다", () => {
    const s1 = accepted(5)
    expect(s1.stateVersion).toBe(1)
    const v = acceptReport(s1, report(6), G, 200)
    expect(v).toMatchObject({
      accepted: true,
      state: { stateVersion: 2, reportSeq: 6, lastReportAt: 200 },
    })
  })

  for (const [name, r, reason] of [
    ["순번 같음", report(5), "stale"],
    ["순번 낮음", report(4), "stale"],
    ["세대 다름", report(6, "gen-old"), "generation"],
  ] as const) {
    test(`${name} → 거절 · 상태 버전 그대로`, () => {
      const s1 = accepted(5)
      const v = acceptReport(s1, r, G, 200)
      expect(v).toEqual({ accepted: false, reason })
      // 거절은 새 상태를 내지 않는다 — 부르는 쪽은 s1을 그대로 둔다
      expect(s1.stateVersion).toBe(1)
      expect(s1.reportSeq).toBe(5)
    })
  }

  test("서버 → 화면: 같은 세대에서 상태 버전이 클 때만 최신 · 같음 · 낮음 · 다른 세대는 버림", () => {
    const cur = { generation: G, stateVersion: 3 }
    expect(isNewerStateEvent(cur, { generation: G, stateVersion: 4 }, G)).toBe(
      true
    )
    expect(isNewerStateEvent(cur, { generation: G, stateVersion: 3 }, G)).toBe(
      false
    )
    expect(isNewerStateEvent(cur, { generation: G, stateVersion: 2 }, G)).toBe(
      false
    )
    expect(
      isNewerStateEvent(cur, { generation: "gen-b", stateVersion: 9 }, G)
    ).toBe(false)
  })
})
