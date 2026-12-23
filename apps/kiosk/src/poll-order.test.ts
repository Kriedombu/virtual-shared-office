import { describe, expect, it } from "vitest"
import { askPoll, beginPoll, finishPoll, POLL_IDLE } from "./poll-order.ts"

describe("KI-77 · KI-56 명령 뒤 다시 받기 차례(D-087)", () => {
  it("받는 중이 아니면 곧바로 떠나고, 끝난 목록을 쓴다", () => {
    const a = askPoll(POLL_IDLE)
    expect(a.start).toBe(true)
    const f = finishPoll(beginPoll(a.next))
    expect(f).toMatchObject({ accept: true, again: false })
  })

  it("받는 도중에 온 다시 받기는 버리지 않는다 — 떠나 있던 목록은 쓰지 않고 곧바로 다시", () => {
    const flying = beginPoll(POLL_IDLE)
    const a = askPoll(flying)
    expect(a.start).toBe(false)
    const f = finishPoll(a.next)
    expect(f).toMatchObject({ accept: false, again: true })
    // 다시 떠난 받기는 쓴다
    const g = finishPoll(beginPoll(f.next))
    expect(g).toMatchObject({ accept: true, again: false })
  })

  it("주기 받기(명령 없음)는 그대로 쓴다", () => {
    const f = finishPoll(beginPoll(POLL_IDLE))
    expect(f).toMatchObject({ accept: true, again: false })
  })
})
