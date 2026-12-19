// 판정 표 03 — 예약의 동시성과 자동화(S-29부터 S-34까지)
// 시드 예약 rsv-seed-1: 회의실 A · 09:20-10:20(뜬 때 09:00 기준) · 일반 사용자
import { describe, expect, test } from "vitest"
import { seoulInstant } from "@vso/core"
import {
  acceptances,
  api,
  checkIn,
  generationOf,
  login,
  start,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)
const ROOM_A = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]

function powers(server: SimulatorServer, ids = ROOM_A) {
  const s = server.world().store
  return ids.map((id) => {
    const v = s.deviceStates.get(id)?.values
    return v && "power" in v ? v.power : undefined
  })
}

/** 회의실 A의 자동화 실행 기록(다른 방의 시드 예약 — 회의실 B 09:30 종료 등 — 은 뺀다) */
function automation(server: SimulatorServer) {
  return server
    .world()
    .store.automationLog.filter((e) => e.roomId === "room-a")
    .map((e) => ({
      kind: e.kind,
      reservationId: e.reservationId,
      revision: e.revision,
      at: e.at,
      commands: e.commands.length,
    }))
}

function roomACommands(server: SimulatorServer) {
  return acceptances(server).filter((a) => ROOM_A.includes(a.deviceId))
}

describe("예약의 동시성과 자동화", () => {
  test("S-29 같은 방 같은 시간에 두 예약을 동시에 → 하나만 됨 · 하나는 충돌", async () => {
    const { server } = await start()
    const [a, b] = [
      await login(server, "demo-admin"),
      await login(server, "demo-user"),
    ]
    const body = {
      roomId: "room-d",
      startAt: "2026-12-18T10:00:00+09:00",
      endAt: "2026-12-18T11:00:00+09:00",
    }
    const results = await Promise.all([
      api(server, "/api/reservations", {
        token: a,
        body: { ...body, title: "가" },
      }),
      api(server, "/api/reservations", {
        token: b,
        body: { ...body, title: "나" },
      }),
      api(server, "/api/reservations", {
        token: a,
        body: { ...body, startAt: "2026-12-18T10:30:00+09:00", title: "다" },
      }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409])
    const made = [...server.world().store.reservations.values()].filter(
      (r) => r.startAt >= seoulInstant("2026-12-18", "00:00")
    )
    expect(made.length).toBe(1)
  })

  test("S-30 시작 직전에 취소 → 시작 작업이 아무것도 안 함", async () => {
    const { server, clock } = await start()
    await clock.advance(at("09:19:59") - clock.now())
    const token = await login(server, "demo-admin")
    expect(
      (
        await api(server, "/api/reservations/rsv-seed-1/cancel", {
          token,
          body: {},
        })
      ).status
    ).toBe(200)
    await clock.advance(at("09:25") - clock.now())
    expect(automation(server)).toEqual([])
    expect(server.world().automation.staleJobs).toBe(1)
    expect(roomACommands(server)).toEqual([])
    expect(powers(server)).toEqual(["off", "off", "off"])
  })

  test("S-31 시작 직전에 시간을 바꿈 → 옛 작업은 아무것도 안 함 · 새 시각에 돎", async () => {
    const { server, clock } = await start()
    await clock.advance(at("09:19:59") - clock.now())
    const token = await login(server, "demo-admin")
    const changed = await api(server, "/api/reservations/rsv-seed-1", {
      method: "PATCH",
      token,
      body: {
        startAt: "2026-12-17T09:45:00+09:00",
        endAt: "2026-12-17T10:45:00+09:00",
      },
    })
    expect(changed.body.reservation).toMatchObject({ revision: 2 })
    await clock.advance(at("09:30") - clock.now())
    expect(automation(server)).toEqual([])
    // 수정 순번 1의 시작 작업(09:20) · 풀림 작업(09:30)
    expect(server.world().automation.staleJobs).toBe(2)
    expect(powers(server)).toEqual(["off", "off", "off"])
    await clock.advance(at("09:46") - clock.now())
    expect(automation(server)).toEqual([
      {
        kind: "start",
        reservationId: "rsv-seed-1",
        revision: 2,
        at: at("09:45"),
        commands: 3,
      },
    ])
    expect(powers(server)).toEqual(["on", "on", "on"])
  })

  test("S-32 종료 작업이 걸린 뒤 연장 → 옛 종료 작업은 아무것도 안 함", async () => {
    const { server, clock } = await start()
    await clock.advance(at("09:21") - clock.now())
    await checkIn(server, "rsv-seed-1") // 풀리지 않게(R5)
    await clock.advance(at("09:30") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    const token = await login(server, "demo-admin")
    const ext = await api(server, "/api/reservations/rsv-seed-1/extend", {
      token,
      body: { minutes: 30 },
    })
    expect(ext.body.reservation).toMatchObject({
      revision: 2,
      endAt: "2026-12-17T10:50:00+09:00",
    })
    await clock.advance(at("10:30") - clock.now())
    expect(automation(server).map((e) => e.kind)).toEqual(["start"])
    // 체크인한 예약의 풀림 작업(09:30) · 수정 순번 1의 종료 작업(10:20)
    expect(server.world().automation.staleJobs).toBe(2)
    expect(powers(server)).toEqual(["on", "on", "on"])
    await clock.advance(at("10:51") - clock.now())
    expect(automation(server).at(-1)).toEqual({
      kind: "end",
      reservationId: "rsv-seed-1",
      revision: 2,
      at: at("10:50"),
      commands: 3,
    })
    expect(powers(server)).toEqual(["off", "off", "off"])
  })

  test("S-33 앞 수정 순번의 자동화 작업이 늦게 돎 → 아무것도 안 함", async () => {
    const { server, clock } = await start()
    const token = await login(server, "demo-admin")
    await api(server, "/api/reservations/rsv-seed-1", {
      method: "PATCH",
      token,
      body: {
        startAt: "2026-12-17T09:45:00+09:00",
        endAt: "2026-12-17T10:45:00+09:00",
      },
    })
    await clock.advance(at("09:46") - clock.now())
    // 한 번 더 바꿈(연장 → 수정 순번 3). 앞 순번(1 · 2)의 작업이 늦게 돌면 아무것도 하지 않아야 한다
    const again = await login(server, "demo-admin")
    await api(server, "/api/reservations/rsv-seed-1/extend", {
      token: again,
      body: { minutes: 15 },
    })
    const gen = generationOf(server)
    const before = roomACommands(server).length
    const w = server.world()
    expect(
      w.automation.run({
        reservationId: "rsv-seed-1",
        revision: 1,
        generation: gen,
        kind: "start",
      })
    ).toBe(false)
    expect(
      w.automation.run({
        reservationId: "rsv-seed-1",
        revision: 2,
        generation: gen,
        kind: "end",
      })
    ).toBe(false)
    expect(
      w.automation.run({
        reservationId: "rsv-seed-1",
        revision: 3,
        generation: "앞-세대",
        kind: "end",
      })
    ).toBe(false)
    await server.idle()
    expect(roomACommands(server).length).toBe(before)
    expect(automation(server).map((e) => [e.kind, e.revision])).toEqual([
      ["start", 2],
    ])
    // 대조: 지금 수정 순번의 작업은 돈다
    expect(
      w.automation.run({
        reservationId: "rsv-seed-1",
        revision: 3,
        generation: gen,
        kind: "end",
      })
    ).toBe(true)
  })

  test("S-34 최신 센서 보고 뒤에 옛 「0명」 보고 → 거절 · 끄지 않음", async () => {
    const { server, clock } = await start()
    await clock.advance(at("09:21") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    const token = await login(server, "demo-admin")
    server.setPeople("room-a", 0) // 「0명」 보고(순번 k)
    await server.idle()
    // 이름 붙인 시나리오: 지금 보고(0명)를 잡아 두었다가 5초 뒤 다시 보냄
    await api(server, "/api/faults", {
      token,
      body: { deviceId: "room-a-occ", scenario: "late-old-report" },
    })
    server.setPeople("room-a", 2) // 최신 보고(순번 k+1)
    await server.idle()
    await clock.advance(5000)
    const store = server.world().store
    expect(store.rejects.map((r) => [r.where, r.reason, r.deviceId])).toEqual([
      ["report", "stale", "room-a-occ"],
    ])
    expect(store.occupancy.get("room-a")).toMatchObject({ count: 2 })
    expect(store.occupancy.get("room-a")?.emptySince).toBeUndefined()
    await clock.advance(10 * 60 * 1000)
    expect(automation(server).map((e) => e.kind)).toEqual(["start"])
    expect(powers(server)).toEqual(["on", "on", "on"])
  })
})
