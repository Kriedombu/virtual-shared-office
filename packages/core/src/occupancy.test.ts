import { describe, expect, test } from "vitest"
import {
  acceptOccupancy,
  disconnectOccupancy,
  occupancyView,
  shouldTurnOffForEmpty,
  type OccupancyReport,
  type OccupancyState,
} from "./occupancy.ts"

const G = "gen-a"
const S = 1000
const report = (
  reportSeq: number,
  count: number,
  createdAt: number
): OccupancyReport => ({
  roomId: "r1",
  generation: G,
  reportSeq,
  count,
  createdAt,
})

function take(
  cur: OccupancyState | undefined,
  r: OccupancyReport,
  receivedAt = r.createdAt
): OccupancyState {
  const v = acceptOccupancy(cur, r, G, receivedAt)
  if (!v.accepted) throw new Error(`거절됨: ${v.reason}`)
  return v.state
}

describe("C-9 재실: 유효 시간 지남 · 끊김 뒤 옛 「0명」", () => {
  test("유효 시간(30초)이 지나면 「알 수 없음」 · 0명으로 치지 않음", () => {
    const s = take(undefined, report(1, 0, 0))
    expect(occupancyView(s, 30 * S)).toBe("absent")
    expect(occupancyView(s, 30 * S + 1)).toBe("unknown")
    // 0명이 10분 넘게 이어졌어도 지금 「알 수 없음」이면 끄지 않음
    expect(shouldTurnOffForEmpty(s, 11 * 60 * S)).toBe(false)
  })

  test("끊긴 뒤에는 「알 수 없음」 · 옛 「0명」 보고는 거절 · 순번이 더 큰 보고가 와야 다시 보임", () => {
    let s = take(undefined, report(1, 0, 0))
    s = take(s, report(2, 3, 1 * S))
    s = disconnectOccupancy(s)
    expect(occupancyView(s, 2 * S)).toBe("unknown")
    expect(acceptOccupancy(s, report(1, 0, 0), G, 3 * S)).toEqual({
      accepted: false,
      reason: "stale",
    })
    expect(acceptOccupancy(s, report(2, 0, 1 * S), G, 3 * S)).toEqual({
      accepted: false,
      reason: "stale",
    })
    s = take(s, report(3, 0, 4 * S))
    expect(occupancyView(s, 4 * S)).toBe("absent")
  })

  test("늦은 「0명」(받은 때 − 만든 때 > 30초)은 표시에는 쓰되 끄기 판단에는 쓰지 않음", () => {
    const v = acceptOccupancy(undefined, report(1, 0, 0), G, 30 * S + 1)
    expect(v).toMatchObject({ accepted: true, late: true })
    if (!v.accepted) return
    expect(v.state.emptySince).toBeUndefined()
    expect(shouldTurnOffForEmpty(v.state, 30 * S + 2)).toBe(false)
  })

  test("0명이 10분 이어지면 끔 · 그 사이 1명이 오면 처음부터", () => {
    let s = take(undefined, report(1, 0, 0))
    let seq = 2
    for (let t = 10 * S; t <= 10 * 60 * S; t += 10 * S)
      s = take(s, report(seq++, 0, t))
    expect(shouldTurnOffForEmpty(s, 10 * 60 * S - 1)).toBe(false)
    expect(shouldTurnOffForEmpty(s, 10 * 60 * S)).toBe(true)
    s = take(s, report(seq++, 1, 10 * 60 * S + 5 * S))
    s = take(s, report(seq++, 0, 10 * 60 * S + 10 * S))
    expect(shouldTurnOffForEmpty(s, 10 * 60 * S + 20 * S)).toBe(false)
  })

  test("세대가 다른 보고 · 음수 인원은 거절", () => {
    expect(
      acceptOccupancy(
        undefined,
        { ...report(1, 0, 0), generation: "gen-old" },
        G,
        0
      )
    ).toEqual({ accepted: false, reason: "generation" })
    expect(acceptOccupancy(undefined, report(1, -1, 0), G, 0)).toEqual({
      accepted: false,
      reason: "malformed",
    })
  })
})
