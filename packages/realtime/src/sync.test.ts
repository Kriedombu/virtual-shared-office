// 판정 표 04 — 다시 맞추는 절차(R-3부터 R-12까지 · 단위: 가짜 연결 · 가짜 시계 · 가짜 REST)
import { describe, expect, test } from "vitest"
import { fullState, settle, stateEvent } from "./testing/fakes.ts"
import {
  DEVICES,
  goLive,
  harness,
  power,
  subscribeCount,
  version,
} from "./testing/harness.ts"

describe("다시 맞추는 절차", () => {
  test("R-3 구독 뒤 전체 상태를 받는 동안 온 이벤트 → 전체 상태보다 새것(같은 세대 · 버전 큼)만 적용", async () => {
    const h = harness()
    h.serve("g1")
    h.rest.hold()
    h.client.start()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("fetching")
    expect(h.rest.waiting).toBe(1)
    // 전체 상태(L1 v1 꺼짐 · L2 v1 꺼짐)를 받는 동안 이벤트가 온다
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 2, "on"))
    h.broker.publish("vso/state/f1/L2", stateEvent("g1", "L2", 1, "on"))
    await h.clock.advance(0)
    // 모아 두기만 — 아직 적용하지 않는다
    expect(h.snap().data).toBeUndefined()
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("live")
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["on", 2])
    // 같은 버전은 새것이 아니다 — 전체 상태 그대로
    expect([power(h, "L2"), version(h, "L2")]).toEqual(["off", 1])
    expect(h.snap().log.some((l) => l.kind === "stale")).toBe(true)
  })

  test("R-4 전체 상태를 받는 도중 서버가 다시 뜸 → 맞춤 끝 아님 · 모아 둔 이벤트 버림 · 1부터 다시", async () => {
    const h = harness()
    h.serve("g1")
    h.rest.hold()
    h.client.start()
    await h.clock.advance(0)
    expect(subscribeCount(h)).toBe(1)
    // 서버가 다시 떴다 — 세대 알림보다 새 세대의 이벤트가 먼저 와 모여 있음
    h.broker.publish("vso/state/f1/L1", stateEvent("g2", "L1", 5, "on"))
    await h.clock.advance(0)
    h.serve("g2")
    h.broker.setGeneration("g2")
    await h.clock.advance(0)
    // 1부터 — 다시 구독
    expect(subscribeCount(h)).toBe(2)
    // 앞 요청(g1 때 낸 것)의 응답이 늦게 와도 맞춤을 끝내지 않는다
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().phase).not.toBe("live")
    expect(h.snap().data).toBeUndefined()
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().generation).toBe("g2")
    // 1부터 다시 할 때 모아 둔 이벤트를 버렸다 — L1은 g2 전체 상태 그대로
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["off", 1])
    expect(
      h.snaps.some((s) => s.phase === "live" && s.generation === "g1")
    ).toBe(false)
  })

  test("R-5 전체 상태를 받은 직후 다시 뜸(받은 세대가 본 세대와 다름) → 끝 아님 · 모은 이벤트 버림 · 간격을 두고 3부터", async () => {
    const h = harness()
    h.serve("g1")
    // 본 세대는 g1인데 받은 전체 상태는 다시 뜬 뒤의 g2
    h.rest.handler = () => ({
      status: 200,
      body: { ...fullOf("g2") },
    })
    h.client.start()
    await h.clock.advance(0)
    expect(h.snap().phase).not.toBe("live")
    expect(h.snap().log.map((l) => l.kind)).toContain("fullStateGeneration")
    expect(subscribeCount(h)).toBe(1)
    expect(h.rest.calls).toHaveLength(1)
    // 간격(1초 ±20%)을 두고 3단계(REST)부터 — 다시 구독하지 않는다
    h.serve("g1")
    await h.clock.advance(1200)
    expect(h.rest.calls).toHaveLength(2)
    expect(subscribeCount(h)).toBe(1)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().generation).toBe("g1")
  })

  test("R-5 받은 직후 세대 알림이 새 세대를 알림 → 받은 것을 적용하지 않고 다시", async () => {
    const h = harness()
    h.serve("g1")
    h.client.start()
    await settle() // 받는 데까지만(적용 직전 확인 타이머는 아직 — 시계를 움직이지 않음)
    expect(h.snap().phase).toBe("verifying")
    h.serve("g2")
    h.broker.setGeneration("g2")
    await h.clock.advance(0)
    expect(
      h.snaps.some((s) => s.phase === "live" && s.generation === "g1")
    ).toBe(false)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().generation).toBe("g2")
  })

  test("R-6 세대를 확인한 직후(적용 직전) 다시 뜸 → 적용하지 않고 1부터", async () => {
    const h = harness()
    h.serve("g1")
    h.rest.hold()
    h.client.start()
    await h.clock.advance(0)
    h.rest.releaseOne()
    // 4단계는 지났고 5단계(적용 직전 확인)는 아직 — 그 사이 세대 알림이 들어와 처리된다
    await settle()
    expect(h.snap().phase).toBe("verifying")
    h.serve("g2")
    h.rest.hold()
    h.broker.setGeneration("g2")
    await settle()
    await h.clock.advance(0) // 앞 맞춤의 5단계 타이머가 돈다
    expect(h.snaps.some((s) => s.phase === "live")).toBe(false)
    expect(subscribeCount(h)).toBe(2)
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().generation).toBe("g2")
  })

  test("R-7 서로 다른 세대의 이벤트가 섞여 옴 → 지금 세대 것만 · 나머지는 기록만", async () => {
    const h = harness()
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", stateEvent("g0", "L1", 9, "on"))
    h.broker.publish("vso/state/f1/L2", stateEvent("g1", "L2", 2, "on"))
    h.broker.publish("vso/state/f1/L1", stateEvent("g9", "L1", 9, "on"))
    await h.clock.advance(0)
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["off", 1])
    expect([power(h, "L2"), version(h, "L2")]).toEqual(["on", 2])
    const logged = h.snap().log.filter((l) => l.kind === "otherGeneration")
    expect(logged.map((l) => l.detail?.generation)).toEqual(["g0", "g9"])
    expect(h.snap().phase).toBe("live")
  })

  test("R-8 한 번에 바꾸는 사이에 새 세대의 이벤트가 옴 → 옛 세대 상태가 남지 않음 · 화면 상태 바꿈은 한 번", async () => {
    const h = harness()
    await goLive(h, "g1", [{ id: "L1" }, { id: "L2" }, { id: "L-old" }])
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 3, "on"))
    h.broker.publish("vso/state/f1/L2", stateEvent("g1", "L2", 4, "on"))
    await h.clock.advance(0)
    // 서버가 다시 뜸 — 새 세대에는 L-old가 없다
    h.serve("g2", [{ id: "L1" }, { id: "L2" }])
    h.rest.hold()
    h.broker.setGeneration("g2")
    await h.clock.advance(0)
    // 맞추는 사이에 새 세대의 이벤트(옛 세대보다 버전이 낮다)가 온다
    h.broker.publish("vso/state/f1/L2", stateEvent("g2", "L2", 2, "on"))
    await h.clock.advance(0)
    const before = h.snaps.length
    h.rest.releaseOne()
    await h.clock.advance(0)
    const during = h.snaps.slice(before)
    const changed = during.filter(
      (s, i) => s.data !== h.snaps[before + i - 1]?.data
    )
    // 데이터가 바뀐 알림은 한 번 — 그 한 번에 세대 · 데이터 · 「맞춤 끝」이 함께
    expect(changed).toHaveLength(1)
    expect(changed[0]?.phase).toBe("live")
    expect(changed[0]?.generation).toBe("g2")
    for (const s of h.snaps) {
      if (s.data?.generation !== "g2") continue
      expect(s.generation).toBe("g2")
      expect(s.data.devices.has("L-old")).toBe(false)
    }
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["off", 1])
    expect([power(h, "L2"), version(h, "L2")]).toEqual(["on", 2])
  })

  test("R-9 전체 상태가 캐시된 옛 응답으로 옴 → 세대가 맞지 않아 걸러짐 · 요청은 no-store", async () => {
    const h = harness()
    h.serve("g1")
    let n = 0
    // 처음 응답은 앞 세대(g0) 때 캐시된 것 — 일부러 넣음
    h.rest.handler = () => ({
      status: 200,
      body: fullOf(n++ === 0 ? "g0" : "g1"),
    })
    h.client.start()
    await h.clock.advance(0)
    expect(
      h.snap().log.find((l) => l.kind === "fullStateGeneration")?.detail
    ).toEqual({ seen: "g1", got: "g0" })
    expect(h.snaps.some((s) => s.data?.generation === "g0")).toBe(false)
    await h.clock.advance(1200)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().generation).toBe("g1")
    expect(h.rest.calls.every((c) => c.cache === "no-store")).toBe(true)
    expect(h.rest.calls[0]?.headers.authorization).toBe("Bearer tok")
  })

  test("R-10 서버에는 최신 보고가 먼저 반영됐는데 그 이벤트가 늦게 옴 → 버전대로 · 늦은 옛 이벤트는 버림", async () => {
    const h = harness()
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 3, "on"))
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 2, "off"))
    await h.clock.advance(0)
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["on", 3])
  })

  test("R-11 낮은 상태 버전의 이벤트가 늦게 옴 · 같은 버전이 또 옴 → 둘 다 버림", async () => {
    const h = harness()
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 4, "on"))
    await h.clock.advance(0)
    const log = h.snap().log.length
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 2, "off"))
    h.broker.publish("vso/state/f1/L1", stateEvent("g1", "L1", 4, "off"))
    await h.clock.advance(0)
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["on", 4])
    expect(
      h
        .snap()
        .log.slice(log)
        .map((l) => l.kind)
    ).toEqual(["stale", "stale"])
  })

  test("R-12 다시 붙은 직후 제어 명령을 냄 → 잠김 · 발행하지 않음 · 「다시 맞추는 중」", async () => {
    const h = harness()
    await goLive(h)
    h.broker.last.drop()
    h.rest.hold()
    await h.clock.advance(0)
    expect(h.snap().controlsLocked).toBe(true)
    await h.clock.advance(1000) // 다시 붙기(1초)
    expect(h.broker.sockets).toHaveLength(2)
    expect(h.broker.last.connected).toBe(true)
    expect(h.snap().phase).toBe("fetching")
    const r = h.client.sendCommand("L1", { power: "on" })
    expect(r).toEqual({ ok: false, reason: "syncing" })
    expect(h.snap().syncing).toBe(true)
    expect(h.snap().controlsLocked).toBe(true)
    await h.clock.advance(0)
    expect(h.broker.commands).toHaveLength(0)
    expect(h.snap().commands.size).toBe(0)
    h.rest.releaseOne()
    await h.clock.advance(0)
    expect(h.snap().controlsLocked).toBe(false)
    expect(h.client.sendCommand("L1", { power: "on" }).ok).toBe(true)
    await h.clock.advance(0)
    expect(h.broker.commands).toHaveLength(1)
  })
})

function fullOf(generation: string) {
  return fullState(generation, DEVICES, ["room-1"])
}
