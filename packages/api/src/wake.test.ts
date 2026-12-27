// 무료 서버가 깨어나는 동안 저절로 다시 묻기(R-5 · D-123 — 모바일 D-068과 같은 값)
import { describe, expect, test } from "vitest"
import { ApiError } from "./client.ts"
import { WAKE, isWaking, wakeDelay, wakeRetry, wakingNow } from "./wake.ts"

const network = new ApiError({ kind: "network" })
const timeout = new ApiError({ kind: "timeout" })
const auth = new ApiError({ kind: "auth", status: 401, problem: undefined })
const server = new ApiError({ kind: "unexpected", status: 502 })

describe("R-5 깨우는 동안 다시 묻기", () => {
  test("연결 안 됨 · 시간 초과만 깨어나는 중 — 서버가 답한 오류 · 다른 오류는 아님", () => {
    expect(
      [network, timeout, auth, server, new Error("x")].map(isWaking)
    ).toEqual([true, true, false, false, false])
  })

  test("깨어나는 중이면 WAKE.retries번까지 · 그 밖은 기본 0번(웹 · 관리자 웹) · 인증은 늘 0번", () => {
    expect(wakeRetry(WAKE.retries - 1, network)).toBe(true)
    expect(wakeRetry(WAKE.retries, network)).toBe(false)
    expect(wakeRetry(0, timeout)).toBe(true)
    expect(wakeRetry(0, server)).toBe(false)
    expect(wakeRetry(0, server, 1)).toBe(true)
    expect(wakeRetry(1, server, 1)).toBe(false)
    expect(wakeRetry(0, auth, 1)).toBe(false)
  })

  test("다음 시도까지 — 시간 초과 뒤 2초 · 끊김 뒤 10초 · 그 밖 1초", () => {
    expect(wakeDelay(0, timeout)).toBe(WAKE.afterTimeoutMs)
    expect(wakeDelay(0, network)).toBe(WAKE.afterNetworkMs)
    expect(wakeDelay(0, server)).toBe(WAKE.otherMs)
  })

  test("화면의 「깨우는 중」 — 다시 묻는 중이고 앞 실패가 깨어나는 중일 때만", () => {
    expect(
      wakingNow({ isFetching: true, failureCount: 1, failureReason: network })
    ).toBe(true)
    expect(
      wakingNow({ isFetching: true, failureCount: 0, failureReason: null })
    ).toBe(false)
    expect(
      wakingNow({ isFetching: false, failureCount: 1, failureReason: network })
    ).toBe(false)
    expect(
      wakingNow({ isFetching: true, failureCount: 1, failureReason: server })
    ).toBe(false)
  })
})
