// D-114 — 3단계 전체 상태의 한도(stateTimeoutMs). React Native Android fetch는 시간 제한이 없어 망이 바뀐 순간의 요청이 끝나지 않을 수 있다
// (에뮬레이터 비행기 모드 20초 → 끔: 「동기화하는 중」에서 멈춤 · 검증기록 15 §7-8). 한도가 지나면 끊고 간격을 두고 다시 · 처음 맞추기만 화면에 알림
import { describe, expect, test } from "vitest"
import type { StateFailure } from "./client.ts"
import { fullState } from "./testing/fakes.ts"
import { DEVICES, goLive, harness } from "./testing/harness.ts"

describe("전체 상태 한도(D-114)", () => {
  test("다시 맞추기의 전체 상태가 끝나지 않으면 한도 뒤 끊고 다시 — 서버 모드로 돌아옴 · 늦게 온 옛 응답은 버림 · 화면 알림 없음", async () => {
    const failures: StateFailure[] = []
    const h = harness({ onStateFailure: (f) => failures.push(f) })
    await goLive(h)
    h.rest.hold()
    h.broker.last.drop()
    // 다시 붙음 → 1-2단계 → 3단계 요청이 끝나지 않음(요청이 나간 때부터 한도를 잰다)
    for (let i = 0; i < 100 && h.rest.waiting === 0; i++)
      await h.clock.advance(100)
    expect(h.snap().phase).toBe("fetching")
    const calls = h.rest.calls.length
    await h.clock.advance(9_999)
    expect(h.snap().phase).toBe("fetching")
    expect(h.snap().log.some((e) => e.kind === "stateTimeout")).toBe(false)
    await h.clock.advance(1)
    expect(h.snap().log.some((e) => e.kind === "stateTimeout")).toBe(true)
    // 옛 요청이 이제야 답함(붙든 응답을 놓음 · 다음 요청부터 바로 답함) — 경주가 끝난 뒤라 쓰지 않음
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().phase).not.toBe("live")
    expect(h.rest.calls.length).toBe(calls)
    // 간격(1초 ±20%) 뒤 다시 요청 → 맞춤
    await h.clock.advance(1_500)
    expect(h.rest.calls.length).toBe(calls + 1)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().mode.kind).toBe("server")
    expect(failures).toEqual([])
  })

  test("처음 맞추기의 전체 상태가 한도를 넘으면 onStateFailure(timeout) — 한 번만 · 그 뒤 답하면 맞춤", async () => {
    const failures: StateFailure[] = []
    const h = harness({
      onStateFailure: (f) => failures.push(f),
      stateTimeoutMs: 4_000,
    })
    h.serve("g1")
    h.rest.hold()
    h.client.start()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("fetching")
    await h.clock.advance(4_000)
    expect(failures).toEqual([{ kind: "timeout", ms: 4_000 }])
    h.rest.releaseOne()
    await h.clock.advance(2_000)
    expect(h.snap().phase).toBe("live")
    expect(failures).toHaveLength(1)
  })

  test("처음 맞추기의 망 오류 · 5xx는 onStateFailure — 한 번 맞춘 뒤의 망 오류 · 5xx는 부르지 않음(끊김으로 다시)", async () => {
    const failures: StateFailure[] = []
    const h = harness({ onStateFailure: (f) => failures.push(f) })
    h.broker.generation = "g1"
    h.rest.handler = () => "network"
    h.client.start()
    await h.clock.advance(0)
    expect(failures).toEqual([{ kind: "network" }])
    let n = 0
    h.rest.handler = () =>
      n++ === 0
        ? { status: 503 }
        : { status: 200, body: fullState("g1", DEVICES, ["room-1"]) }
    await h.clock.advance(2_000)
    expect(failures).toEqual([
      { kind: "network" },
      { kind: "status", status: 503 },
    ])
    await h.clock.advance(5_000)
    expect(h.snap().phase).toBe("live")
    // 맞춘 뒤 — 다시 맞추기의 실패는 화면에 알리지 않는다
    h.rest.handler = () => "network"
    h.broker.last.drop()
    await h.clock.advance(3_000)
    h.rest.handler = () => ({ status: 503 })
    await h.clock.advance(3_000)
    expect(failures).toHaveLength(2)
    h.serve("g1")
    await h.clock.advance(60_000)
    expect(h.snap().phase).toBe("live")
  })
})
