// 판정 표 17 PF-23 — 갱신 묶음 처리: 실시간 단계의 이벤트를 모아 한 번에 적용(다시 맞추기 규칙 R-1-R-29는 sync · reconnect 시험이 그대로 본다)
import { describe, expect, test } from "vitest"
import { LIVE_BATCH_MAX_WAIT_MS } from "@vso/core"
import { applyEvent, applyEvents } from "./client.ts"
import { settle, stateEvent } from "./testing/fakes.ts"
import { goLive, harness, power, version } from "./testing/harness.ts"
import type { EventMessage } from "./protocol.ts"

const ev = (...a: Parameters<typeof stateEvent>) =>
  stateEvent(...a) as unknown as EventMessage

describe("갱신 묶음 처리", () => {
  test("PF-23 묶어 적용 = 하나씩 적용 — 새 버전 · 같은 버전 · 낮은 버전 · 다른 세대 · 모르는 기기가 섞여도", async () => {
    const h = harness()
    await goLive(h)
    const data = h.snap().data!
    const evs = [
      ev("g1", "L1", 2, "on"),
      ev("g1", "L1", 2, "off"), // 같은 버전 — 버림
      ev("g1", "L2", 3, "on"),
      ev("g1", "L1", 1, "off"), // 앞 이벤트보다 낮음 — 버림
      ev("g0", "L2", 9, "off"), // 다른 세대 — 버림
      ev("g1", "X9", 5, "on"), // 모르는 기기 — 버림
      ev("g1", "L1", 4, "off"),
    ]
    let one = data
    const whys: string[] = []
    for (const e of evs) {
      const r = applyEvent(one, e, "g1", true)
      if (r.ok) one = r.data
      else whys.push(r.why)
    }
    const all = applyEvents(data, evs, "g1", true)
    expect(all.data).toEqual(one)
    expect(all.rejected.map((x) => x.why)).toEqual(whys)
    expect(all.applied.length).toBe(evs.length - whys.length)
    // 바꾼 것이 없으면 같은 데이터(복사 없음)
    expect(applyEvents(data, [evs[4]!], "g1", true).data).toBe(data)
  })

  test("D-091 예약 사건 — 같은 수정 순번(체크인 · D-035)은 칸 그대로 받은 수만 올림 · 큰 순번은 갈아 끼움(수 0) · 낮은 순번은 버림", async () => {
    const h = harness()
    await goLive(h)
    const rsv = (revision: number, title: string) =>
      ({
        type: "reservation",
        generation: "g1",
        roomId: "room-c",
        reservation: {
          id: "rsv-1",
          roomId: "room-c",
          revision,
          cancelled: false,
          title,
        },
      }) as unknown as EventMessage
    const evs = [
      rsv(1, "만듦"),
      rsv(1, "같은 순번"), // 체크인 — 받은 수 1 · 칸은 그대로
      rsv(1, "같은 순번"), // 또 — 받은 수 2
      rsv(0, "낮음"), // 버림
    ]
    const all = applyEvents(h.snap().data!, evs, "g1", true)
    expect(all.rejected.map((x) => x.why)).toEqual(["stale"])
    const got = all.data.reservations.get("rsv-1")!
    expect([got.revision, got["title"], got.notices]).toEqual([1, "만듦", 2])
    const next = applyEvents(all.data, [rsv(2, "끝냄")], "g1", true)
    const n = next.data.reservations.get("rsv-1")!
    expect([n.revision, n["title"], n.notices ?? 0]).toEqual([2, "끝냄", 0])
    // 하나씩 적용한 것과 같음(PF-23)
    let one = h.snap().data!
    for (const e of evs) {
      const r = applyEvent(one, e, "g1", true)
      if (r.ok) one = r.data
    }
    expect(all.data).toEqual(one)
  })

  test("PF-25 「전」 판(liveBatch false) — 받는 자리에서 하나씩 적용 · 이벤트마다 기기 표 복사", async () => {
    const h = harness({ liveBatch: false })
    await goLive(h)
    const before = h.snaps.length
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 2, "on"))
    h.broker.publish("vso/state/f1/L2", ev("g1", "L2", 2, "on"))
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 3, "off"))
    await settle()
    // 타이머를 돌리지 않아도 이미 적용됨
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["off", 3])
    const dataSnaps = h.snaps
      .slice(before)
      .filter(
        (s, i, all) => s.data !== (i === 0 ? undefined : all[i - 1]?.data)
      )
    expect(dataSnaps.length).toBe(3)
  })

  test("PF-23 실시간 단계에서 한꺼번에 온 이벤트 → 묶음 창 뒤 알림 한 번 · 기기 표 복사 한 번", async () => {
    const h = harness()
    await goLive(h)
    const before = h.snaps.length
    const devicesBefore = h.snap().data!.devices
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 2, "on"))
    h.broker.publish("vso/state/f1/L2", ev("g1", "L2", 2, "on"))
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 3, "off"))
    await h.clock.advance(0)
    const dataSnaps = h.snaps
      .slice(before)
      .filter(
        (s, i, all) => s.data !== (i === 0 ? undefined : all[i - 1]?.data)
      )
    expect(dataSnaps.length).toBe(1)
    expect([power(h, "L1"), version(h, "L1")]).toEqual(["off", 3])
    expect([power(h, "L2"), version(h, "L2")]).toEqual(["on", 2])
    expect(h.snap().data!.devices).not.toBe(devicesBefore)
  })

  test("PF-23 모아 둔 보고는 뒤에 온 세대 알림보다 먼저 적용(받은 차례)", async () => {
    const h = harness()
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 2, "on"))
    // 묶음 창(타이머)이 돌기 전에 세대가 바뀜 — 앞 세대의 보고가 먼저 들어가고 그다음 1부터 다시
    h.serve("g2")
    h.broker.setGeneration("g2")
    await settle()
    const log = h.snap().log.map((l) => l.kind)
    expect(log).toContain("generationChanged")
    // 세대 바뀜을 적기 전의 스냅숏에 앞 세대 보고가 있었다
    const applied = h.snaps.find(
      (s) => s.data?.devices.get("L1")?.state?.stateVersion === 2
    )
    expect(applied?.log.some((l) => l.kind === "generationChanged")).toBe(false)
  })

  test("PF-18 받음 손잡이 — 실시간 단계의 이벤트마다 받은 때 한 번(적용 전)", async () => {
    let received = 0
    const h = harness({ onLiveEvent: () => (received += 1) })
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 2, "on"))
    h.broker.publish("vso/state/f1/L2", ev("g1", "L2", 2, "on"))
    await settle()
    expect(received).toBe(2)
    expect(version(h, "L1")).toBe(1)
    await h.clock.advance(0)
    expect(version(h, "L1")).toBe(2)
  })

  test("PF-23 타이머가 굶어도(기아 상태) 받을 때마다 묶음 나이를 봐 최대 기다림을 넘으면 그 자리에서 적용", async () => {
    const h = harness()
    await goLive(h)
    h.broker.publish("vso/state/f1/L1", ev("g1", "L1", 2, "on"))
    await settle()
    // 타이머를 돌리지 않고 시간만 흐름(바쁜 브라우저가 타이머를 미룸)
    h.clock.jump(LIVE_BATCH_MAX_WAIT_MS - 1)
    h.broker.publish("vso/state/f1/L2", ev("g1", "L2", 2, "on"))
    await settle()
    expect(version(h, "L1")).toBe(1)
    h.clock.jump(1)
    h.broker.publish("vso/state/f1/L2", ev("g1", "L2", 3, "off"))
    await settle()
    // 셋째 메시지를 받을 때 묶음 나이가 최대 기다림에 닿아 셋이 한 번에
    expect([version(h, "L1"), version(h, "L2")]).toEqual([2, 3])
  })
})
