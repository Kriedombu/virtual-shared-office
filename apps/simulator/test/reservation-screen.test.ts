// 판정 표 03 — S-49 · S-50 · S-51 [추가](판정 표 09 W-3 화면 줄의 서버 쪽 — D-026 · 계약 1.4.0)
// S-49 `late-zero`(30초 넘게 늦은 「0명」 — 순번은 큼) · S-50 실행 기록의 kept · keptForNext · emptyOff를 진행 중 예약에 붙임 · S-51 손 조작 칸(manualOverride)
// 회의실 A 시드 예약 rsv-seed-1: 09:20-10:20(뜬 때 09:00 기준) · 일반 사용자
import { describe, expect, test } from "vitest"
import { occupancyView, seoulInstant } from "@vso/core"
import {
  api,
  checkIn,
  command,
  connect,
  generationOf,
  login,
  start,
  waitFor,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)
const ROOM_A = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const SENSOR = "room-a-occ"

function powers(server: SimulatorServer) {
  const s = server.world().store
  return ROOM_A.map((id) => {
    const v = s.deviceStates.get(id)?.values
    return v && "power" in v ? v.power : undefined
  })
}

const emptyOffs = (server: SimulatorServer) =>
  server
    .world()
    .store.automationLog.filter(
      (e) => e.kind === "emptyOff" && e.roomId === "room-a"
    )

/** 사람 계정이 보는 예약 하나(REST) — 시계를 감으면 토큰(15분)이 끝나므로 부를 때마다 새로 받는다 */
async function reservation(
  server: SimulatorServer,
  _token: string,
  id: string
): Promise<Record<string, unknown>> {
  const token = await login(server, "demo-admin")
  const r = await api(server, "/api/reservations", { token })
  const list = r.body.reservations as Record<string, unknown>[]
  return list.find((x) => x.id === id)!
}

describe("W-3 화면 줄의 서버 쪽", () => {
  test("S-49 late-zero → 0명 보고를 35초 붙잡았다 보냄(순번은 큼) · 표시에는 씀 · 0명 셈은 그 뒤 보고부터", async () => {
    const { server, clock } = await start({ periodicReports: true })
    await clock.advance(at("09:21") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    const store = () => server.world().store
    const before = store().occupancy.get("room-a")!
    expect(before.count).toBe(3)
    const token = await login(server, "demo-admin")
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: SENSOR, scenario: "late-zero" },
        })
      ).status
    ).toBe(200)
    const held = clock.now()
    // 붙잡은 사이 사람이 나감(그 뒤 보고는 0명)
    server.setPeople("room-a", 0)
    await clock.advance(31_000)
    expect(occupancyView(store().occupancy.get("room-a"), clock.now())).toBe(
      "unknown"
    )
    await clock.advance(held + 35_000 - clock.now())
    const late = store().occupancy.get("room-a")!
    // 늦은 0명 — 받음(순번이 앞 보고보다 큼) · 표시는 「재실 없음」 · 셈은 시작하지 않음(D-014)
    expect(late.reportSeq).toBeGreaterThan(before.reportSeq)
    expect(late.count).toBe(0)
    // 셈은 늦은 0명의 만든 때(붙잡기 시작)가 아니라 그 뒤 정상 보고의 만든 때부터(같은 ms에 온 정상 보고가 있으면 그 값)
    expect(late.emptySince ?? Infinity).toBeGreaterThanOrEqual(held + 35_000)
    expect(occupancyView(late, clock.now())).toBe("absent")
    const log = store().faultLog.map((e) => [e.step.kind, e.deviceId])
    expect(log).toEqual([["lateZero", SENSOR]])
    const heldSeq = Number(
      /^0명 보고 순번 (\d+)를 35000ms 붙잡았다 보냄$/.exec(
        store().faultLog[0]!.condition
      )?.[1]
    )
    // 붙잡은 보고의 순번이 앞 보고보다 크다(옛 보고가 아니다) · 거절 없이 받음
    expect(heldSeq).toBe(before.reportSeq + 1)
    expect(late.reportSeq).toBeGreaterThanOrEqual(heldSeq)
    expect(
      store()
        .rejects.filter((r) => r.deviceId === SENSOR)
        .map((r) => r.reason)
    ).toEqual([])
    // 그 뒤 첫 정상 보고부터 센다 — 붙잡기 시작에서 10분 + 10초(늦은 0명으로 셌다면 이미 끔)에도 켜진 그대로
    await clock.advance(held + 10 * 60_000 + 10_000 - clock.now())
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 첫 정상 보고(붙잡기 끝 + 1초 안) + 10분이 지나면 끔
    await clock.advance(held + 36_000 + 10 * 60_000 + 2000 - clock.now())
    expect(emptyOffs(server).map((e) => e.commands.length)).toEqual([3])
    expect(emptyOffs(server)[0]!.at).toBeGreaterThanOrEqual(
      held + 35_000 + 10 * 60_000
    )
    expect(powers(server)).toEqual(["off", "off", "off"])
  })

  test("S-50 실행 기록 — 시작 때 이미 켜진 기기는 kept · 종료 때 다음 예약이 15분 안이면 keptForNext · 재실 0명 끄기는 진행 중 예약에 붙음", async () => {
    const { server, clock } = await start({ periodicReports: true })
    const admin = await login(server, "demo-admin")
    const gen = generationOf(server)
    // 시작 전 사람이 조명 1을 켬 → 시작 때 그대로(kept)
    await clock.advance(at("09:19") - clock.now())
    const conn = await connect(server, await login(server, "demo-admin"))
    await command(conn, "room-a-light-1", {
      commandId: "s50-on",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(() => powers(server)[0] === "on", "조명 1이 켜짐(사람 조작)")
    // 같은 방 다음 예약 — 끝(10:20)에서 10분 뒤 시작
    const next = await api(server, "/api/reservations", {
      token: await login(server, "demo-admin"),
      body: {
        roomId: "room-a",
        startAt: "2026-12-17T10:30:00+09:00",
        endAt: "2026-12-17T11:00:00+09:00",
        title: "이어지는 회의",
      },
    })
    expect(next.status).toBe(201)
    await clock.advance(at("09:20:01") - clock.now())
    let seed = await reservation(server, admin, "rsv-seed-1")
    expect(seed.automation).toEqual([
      expect.objectContaining({
        kind: "start",
        kept: ["room-a-light-1"],
        commands: [
          expect.objectContaining({ deviceId: "room-a-light-2" }),
          expect.objectContaining({ deviceId: "room-a-hvac" }),
        ],
      }),
    ])
    // 진행 중 재실 0명 10분 → 끔 — 그 기록이 진행 중 예약(rsv-seed-1)에 붙음
    server.setPeople("room-a", 0)
    await clock.advance(at("09:31:30") - clock.now())
    seed = await reservation(server, admin, "rsv-seed-1")
    const records = seed.automation as Record<string, unknown>[]
    expect(records.map((r) => r.kind)).toEqual(["start", "emptyOff"])
    expect(records[1]).toMatchObject({ revision: 1, kept: [] })
    expect(emptyOffs(server)[0]!.reservationId).toBe("rsv-seed-1")
    // 종료 — 다음 예약이 10분 뒤라 둠(keptForNext · 명령 없음)
    await clock.advance(at("10:20:01") - clock.now())
    seed = await reservation(server, admin, "rsv-seed-1")
    expect((seed.automation as Record<string, unknown>[]).at(-1)).toMatchObject(
      { kind: "end", keptForNext: true, commands: [], kept: [] }
    )
  })

  test("S-51 손 조작 칸 — 예약 중 사람이 그 방 기기를 조작하면 manualOverride · 손 조작 동안 0명 끄기 안 돎(D-026) · 풀림 종료 · 취소 · 다음 예약 시작", async () => {
    const { server, clock } = await start({ periodicReports: true })
    const admin = await login(server, "demo-admin")
    const gen = generationOf(server)
    await clock.advance(at("09:21") - clock.now())
    expect(
      (await reservation(server, admin, "rsv-seed-1")).manualOverride
    ).toBe(false)
    const conn = await connect(server, await login(server, "demo-admin"))
    await command(conn, "room-a-light-1", {
      commandId: "s51-off",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(() => powers(server)[0] === "off", "조명 1이 꺼짐")
    expect(
      (await reservation(server, admin, "rsv-seed-1")).manualOverride
    ).toBe(true)
    // 손 조작 동안 재실 0명 10분이 지나도 끄지 않음 · 꺼 둔 조명 1을 다시 켜지 않음
    server.setPeople("room-a", 0)
    await clock.advance(at("10:19") - clock.now())
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["off", "on", "on"])
    // 풀림 ① 예약 종료
    await clock.advance(at("10:20:01") - clock.now())
    expect(
      (await reservation(server, admin, "rsv-seed-1")).manualOverride
    ).toBe(false)
    expect(server.world().store.manualOverride.has("room-a")).toBe(false)

    // 풀림 ② 취소 · ③ 같은 방 다음 예약 시작
    const mk = async (start: string, end: string) => {
      const r = await api(server, "/api/reservations", {
        token: admin2,
        body: { roomId: "room-a", startAt: start, endAt: end },
      })
      expect(r.status).toBe(201)
      return (r.body.reservation as { id: string }).id
    }
    const admin2 = await login(server, "demo-admin")
    const first = await mk(
      "2026-12-17T10:45:00+09:00",
      "2026-12-17T11:00:00+09:00"
    )
    const second = await mk(
      "2026-12-17T11:00:00+09:00",
      "2026-12-17T11:30:00+09:00"
    )
    await clock.advance(at("10:46") - clock.now())
    await checkIn(server, first) // 풀리지 않게(R5) — ③ 다음 예약 시작으로 풀리는지 본다
    const conn2 = await connect(server, await login(server, "demo-admin"))
    await command(conn2, "room-a-hvac", {
      commandId: "s51-hvac",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(() => powers(server)[2] === "off", "냉난방이 꺼짐")
    expect((await reservation(server, admin, first)).manualOverride).toBe(true)
    await clock.advance(at("11:00:01") - clock.now())
    expect((await reservation(server, admin, first)).manualOverride).toBe(false)
    expect((await reservation(server, admin, second)).manualOverride).toBe(
      false
    )
    const conn3 = await connect(server, await login(server, "demo-admin"))
    await command(conn3, "room-a-hvac", {
      commandId: "s51-hvac-2",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(() => powers(server)[2] === "off", "냉난방이 다시 꺼짐")
    expect((await reservation(server, admin, second)).manualOverride).toBe(true)
    const cancelled = await api(server, `/api/reservations/${second}/cancel`, {
      token: await login(server, "demo-admin"),
      body: {},
    })
    expect(cancelled.status).toBe(200)
    expect(server.world().store.manualOverride.has("room-a")).toBe(false)
  })
})
