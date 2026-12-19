// 판정 표 03 — 체크인 · 풀림 · 지금 끝내기 · 상태 칸(S-52-S-56 · S-58 · 계약 1.5.0 CR-06)
// 시드(뜬 때 09:00 기준): rsv-seed-1 회의실 A 09:20-10:20(일반 사용자) · rsv-seed-2 회의실 B 08:30-09:30(운영자 · 뜬 때 진행 중) ·
// rsv-seed-3 회의실 C 11:00-12:00(일반 사용자) · rsv-seed-4 회의실 D 13:00-14:00(관리자)
// 시험 서버는 1초 주기 보고를 끈다 — 재실 「있음」 체크인은 setPeople(곧바로 보고)로만 난다
import { describe, expect, test } from "vitest"
import { seoulInstant, toSeoulIso } from "@vso/core"
import {
  api,
  command,
  connect,
  generationOf,
  injectInternal,
  login,
  start,
  trialToken,
  waitFor,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)
const iso = (time: string) => toSeoulIso(at(time))
const ROOM_A = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]

type View = {
  id: string
  revision: number
  status: string
  releaseAt?: string
  checkIn?: { at: string; by: string } | null
  checkedIn?: boolean
  endAt: string
  automation?: { kind: string; at: string; note: string; commands: unknown[] }[]
}

async function view(
  server: SimulatorServer,
  id: string,
  userId = "demo-admin"
): Promise<View> {
  const token = await login(server, userId)
  const r = await api(server, "/api/reservations", { token })
  return (r.body.reservations as View[]).find((x) => x.id === id)!
}

const post = async (
  server: SimulatorServer,
  path: string,
  token: string,
  key?: string
) =>
  api(server, path, {
    token,
    body: {},
    ...(key === undefined ? {} : { headers: { "idempotency-key": key } }),
  })

function powers(server: SimulatorServer, ids = ROOM_A) {
  const s = server.world().store
  return ids.map((id) => {
    const v = s.deviceStates.get(id)?.values
    return v && "power" in v ? v.power : undefined
  })
}

describe("체크인 · 풀림 · 지금 끝내기(계약 1.5.0)", () => {
  test("S-52 체크인 단추 — 시작 전 409 · 시작 뒤 200(inUse · checkIn · revision 그대로) · 같은 키 = 처음 응답 · 권한 · 체크인한 예약은 종료 작업이 그대로 돎", async () => {
    const { server, clock } = await start()
    const user = await login(server, "demo-user")
    const path = "/api/reservations/rsv-seed-1/check-in"
    // 시작 전
    expect(await post(server, path, user)).toMatchObject({
      status: 409,
      body: { code: "NOT_STARTED" },
    })
    await clock.advance(at("09:21") - clock.now())
    const user2 = await login(server, "demo-user")
    // 권한 — 일반 사용자는 남의 예약 403 · 키오스크는 맡은 방(체험 단말 = 회의실 B)만
    expect(
      (await post(server, "/api/reservations/rsv-seed-4/check-in", user2))
        .status
    ).toBe(403)
    const kiosk = await trialToken(server)
    expect((await post(server, path, kiosk)).status).toBe(403)
    // 체크인 — 일반 사용자 자기 예약
    const first = await post(server, path, user2, "ci-1")
    expect(first.status).toBe(200)
    expect(first.body.reservation).toMatchObject({
      revision: 1,
      status: "inUse",
      checkIn: { at: iso("09:21"), by: "user" },
    })
    expect(
      (first.body.reservation as Record<string, unknown>).releaseAt
    ).toBeUndefined()
    // 같은 키 = 처음 응답 · 새 키로 다시 눌러도 처음 체크인 그대로
    await clock.advance(30_000)
    const again = await post(server, path, user2, "ci-1")
    expect([again.status, again.body]).toEqual([first.status, first.body])
    const other = await post(server, path, user2, "ci-2")
    expect(other.status).toBe(200)
    expect(other.body.reservation).toMatchObject({
      checkIn: { at: iso("09:21"), by: "user" },
    })
    // 키오스크는 맡은 방의 예약이면 누가 만들었든(회의실 B 시드 — 운영자 예약)
    const k = await post(server, "/api/reservations/rsv-seed-2/check-in", kiosk)
    expect(k.status).toBe(200)
    expect(
      server.world().store.reservations.get("rsv-seed-2")?.checkIn
    ).toEqual({ at: clock.now(), by: "terminal" })
    // 운영자는 모두
    const op = await login(server, "demo-operator")
    expect((await post(server, path, op)).status).toBe(200)
    // 체크인은 수정 순번을 올리지 않으므로 종료 작업(수정 순번 1)이 그대로 돎 · 풀리지 않음
    await clock.advance(at("10:21") - clock.now())
    const done = await view(server, "rsv-seed-1")
    expect(done).toMatchObject({ revision: 1, status: "ended" })
    expect(done.automation?.map((e) => e.kind)).toEqual(["start", "end"])
    // 끝난 예약 409 ENDED
    expect(
      await post(server, path, await login(server, "demo-user"))
    ).toMatchObject({ status: 409, body: { code: "ENDED" } })
    // 취소된 예약 409 CANCELLED
    const admin = await login(server, "demo-admin")
    await post(server, "/api/reservations/rsv-seed-3/cancel", admin)
    expect(
      await post(server, "/api/reservations/rsv-seed-3/check-in", admin)
    ).toMatchObject({ status: 409, body: { code: "CANCELLED" } })
    expect(
      (await post(server, "/api/reservations/none/check-in", admin)).status
    ).toBe(404)
  })

  test("S-53 재실 「있음」 보고로 체크인 — 시작 전 · 늦은 보고(30초 넘음) · 「알 수 없음」은 치지 않음", async () => {
    const { server, clock } = await start()
    // 시작 전 「있음」 보고 — 예약 시간 밖
    await clock.advance(at("09:10") - clock.now())
    server.setPeople("room-a", 2)
    await server.idle()
    await clock.advance(at("09:21") - clock.now())
    expect(
      server.world().store.reservations.get("rsv-seed-1")?.checkIn
    ).toBeNull()
    // 늦은 「있음」 보고(만든 때가 31초 앞 · 순번은 큼) — 받기는 하되 체크인으로 치지 않음
    const store = server.world().store
    const cur = store.deviceStates.get("room-a-occ")!
    await injectInternal(server, "vso/dev/report/room-a-occ", {
      type: "report",
      report: {
        deviceId: "room-a-occ",
        generation: generationOf(server),
        reportSeq: cur.reportSeq + 1,
        appliedSeq: cur.appliedSeq,
        values: { kind: "occupancySensor", count: 2 },
        createdAt: clock.now() - 31_000,
      },
    })
    await waitFor(
      () =>
        store.deviceStates.get("room-a-occ")!.reportSeq === cur.reportSeq + 1,
      "늦은 보고를 받음"
    )
    await server.idle()
    expect(store.occupancy.get("room-a")).toMatchObject({ count: 2 })
    expect(store.reservations.get("rsv-seed-1")?.checkIn).toBeNull()
    // 시뮬레이터의 보고 순번을 따라잡게 「0명」 둘(첫째는 같은 순번이라 거절)
    server.setPeople("room-a", 0)
    server.setPeople("room-a", 0)
    await server.idle()
    expect(store.occupancy.get("room-a")).toMatchObject({ count: 0 })
    expect(store.reservations.get("rsv-seed-1")?.checkIn).toBeNull()
    // 「알 수 없음」 — 센서가 보고를 멈추면(60초) 사람 수를 바꿔도 보고가 없어 체크인 없음
    const admin = await login(server, "demo-admin")
    await api(server, "/api/faults", {
      token: admin,
      body: { deviceId: "room-a-occ", scenario: "sensor-silence" },
    })
    await clock.advance(at("09:21:30") - clock.now())
    server.setPeople("room-a", 3)
    await server.idle()
    expect(store.reservations.get("rsv-seed-1")?.checkIn).toBeNull()
    await api(server, "/api/faults", {
      method: "DELETE",
      token: admin,
    })
    // 유효 · 순번 맞음 · 늦지 않은 「있음」 보고 → 체크인(by occupancy)
    await clock.advance(at("09:23:30") - clock.now())
    server.setPeople("room-a", 4)
    await server.idle()
    expect(store.reservations.get("rsv-seed-1")?.checkIn).toEqual({
      at: at("09:23:30"),
      by: "occupancy",
    })
    expect(await view(server, "rsv-seed-1")).toMatchObject({
      revision: 1,
      status: "inUse",
      checkIn: { at: iso("09:23:30"), by: "occupancy" },
    })
    // 풀릴 시각이 지나도 풀리지 않음
    await clock.advance(at("09:31") - clock.now())
    expect(store.reservations.get("rsv-seed-1")?.released).toBe(false)
  })

  test("S-54 체크인 없이 시작 + 10분 → 풀림(revision 오름 · 겹침에서 빠짐 · 손 조작 풀림 · ④로 끔 · 기록 release) · 체크인한 예약은 풀리지 않음", async () => {
    const { server, clock } = await start()
    const store = server.world().store
    // 회의실 C는 체크인해 둔다 — 풀림 작업이 실행 직전 체크인을 다시 읽는지
    await clock.advance(at("09:21") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 손 조작(사람이 회의실 A 조명 1을 끔)
    const conn = await connect(server, await login(server, "demo-admin"))
    await command(conn, "room-a-light-1", {
      commandId: "s54-off",
      target: { power: "off" },
      generation: generationOf(server),
    })
    await waitFor(
      () => store.manualOverride.get("room-a") === "rsv-seed-1",
      "손 조작"
    )
    // 재실 「없음」(유효) — 풀릴 때 끄기를 할 수 있게(「알 수 없음」이면 끄지 않음)
    await clock.advance(at("09:29:50") - clock.now())
    server.setPeople("room-a", 0)
    await server.idle()
    // 9분 59초까지는 체크인 전
    await clock.advance(at("09:29:59") - clock.now())
    expect(await view(server, "rsv-seed-1")).toMatchObject({
      status: "awaitingCheckIn",
      releaseAt: iso("09:30"),
      revision: 1,
    })
    await clock.advance(at("09:30") - clock.now())
    const released = await view(server, "rsv-seed-1")
    expect(released).toMatchObject({
      status: "released",
      revision: 2,
      checkIn: null,
    })
    expect(released.automation?.at(-1)).toMatchObject({
      kind: "release",
      at: iso("09:30"),
      commands: [
        { deviceId: "room-a-light-2", power: "off" },
        { deviceId: "room-a-hvac", power: "off" },
      ],
    })
    expect(store.manualOverride.has("room-a")).toBe(false)
    await waitFor(
      () => powers(server).every((p) => p === "off"),
      "회의실 A가 꺼짐"
    )
    // 겹침 검사에서 빠짐 — 풀린 예약의 시간(09:20-10:20) 안에 새 예약 201
    const admin = await login(server, "demo-admin")
    expect(
      (
        await api(server, "/api/reservations", {
          token: admin,
          body: {
            roomId: "room-a",
            startAt: "2026-12-17T09:45:00+09:00",
            endAt: "2026-12-17T10:15:00+09:00",
          },
        })
      ).status
    ).toBe(201)
    // 종료 작업(수정 순번 1)은 아무것도 하지 않음 — 풀림 기록 하나
    await clock.advance(at("10:21") - clock.now())
    expect(
      store.automationLog
        .filter((e) => e.reservationId === "rsv-seed-1")
        .map((e) => e.kind)
    ).toEqual(["start", "release"])
    // 풀린 예약에 바꾸기 · 연장 · 취소 · 체크인 → 409 RELEASED
    const admin2 = await login(server, "demo-admin")
    for (const [method, path, body] of [
      [
        "PATCH",
        "/api/reservations/rsv-seed-1",
        { startAt: iso("10:30"), endAt: iso("11:00") },
      ],
      ["POST", "/api/reservations/rsv-seed-1/extend", { minutes: 15 }],
      ["POST", "/api/reservations/rsv-seed-1/cancel", {}],
      ["POST", "/api/reservations/rsv-seed-1/check-in", {}],
      ["POST", "/api/reservations/rsv-seed-1/finish", {}],
    ] as const)
      expect(
        await api(server, path, { method, token: admin2, body })
      ).toMatchObject({ status: 409, body: { code: "RELEASED" } })
    // 체크인한 예약(회의실 C)은 풀릴 시각이 지나도 그대로
    await clock.advance(at("11:01") - clock.now())
    expect(
      (
        await post(
          server,
          "/api/reservations/rsv-seed-3/check-in",
          await login(server, "demo-user")
        )
      ).status
    ).toBe(200)
    await clock.advance(at("11:11") - clock.now())
    expect(await view(server, "rsv-seed-3")).toMatchObject({
      status: "inUse",
      revision: 1,
    })
  })

  test("S-54 풀림 때 재실 「알 수 없음」이면 끄지 않음 · 같은 방 다음 예약이 15분 안이면 둠 · 종료 ④는 15분 뒤 시작도 이어짐(포함)", async () => {
    const { server, clock } = await start()
    const store = server.world().store
    // 회의실 A — 재실 보고 없음(「알 수 없음」)
    await clock.advance(at("09:30") - clock.now())
    const a = store.automationLog.find(
      (e) => e.reservationId === "rsv-seed-1" && e.kind === "release"
    )
    expect(a).toMatchObject({ commands: [], kept: [] })
    expect(a?.note).toContain("알 수 없어")
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 회의실 B(시드는 09:30 끝) — 15분 예약 X를 풀 때 다음 예약 Y가 5분 뒤 → 둠
    const admin = await login(server, "demo-admin")
    const make = async (s: string, e: string) => {
      const r = await api(server, "/api/reservations", {
        token: admin,
        body: { roomId: "room-b", startAt: iso(s), endAt: iso(e) },
      })
      expect(r.status).toBe(201)
      return (r.body.reservation as { id: string }).id
    }
    const x = await make("09:45", "10:00")
    const y = await make("10:00", "10:30")
    await make("10:45", "11:00")
    await clock.advance(at("09:54:50") - clock.now())
    server.setPeople("room-b", 0)
    await server.idle()
    await clock.advance(at("09:55") - clock.now())
    expect(
      store.automationLog.find(
        (e) => e.reservationId === x && e.kind === "release"
      )
    ).toMatchObject({ commands: [], keptForNext: true })
    // Y를 체크인하고 10:30에 끝냄 — 다음 예약이 정확히 15분 뒤(10:45) → 「이어짐」(판정 표 09 「사람이 정할 것」 19번)
    await clock.advance(at("10:01") - clock.now())
    const admin2 = await login(server, "demo-admin")
    await post(server, `/api/reservations/${y}/check-in`, admin2)
    await clock.advance(at("10:30") - clock.now())
    expect(
      store.automationLog.find((e) => e.reservationId === y && e.kind === "end")
    ).toMatchObject({ commands: [], keptForNext: true })
  })

  test("S-55 풀림과 체크인 · 시간 변경이 겹침 — 하나만 · 시작을 바꾸면 풀릴 시각도 · 체크인 뒤 시간 변경은 체크인 유지(시작을 지금 뒤로 미루면 지움)", async () => {
    const { server, clock } = await start()
    const store = server.world().store
    // 풀릴 시각 직전 체크인 → 풀림 작업은 아무것도 안 함
    await clock.advance(at("09:29:59") - clock.now())
    expect(
      (
        await post(
          server,
          "/api/reservations/rsv-seed-1/check-in",
          await login(server, "demo-user")
        )
      ).status
    ).toBe(200)
    await clock.advance(at("09:30") - clock.now())
    expect(store.reservations.get("rsv-seed-1")?.released).toBe(false)
    // 체크인 뒤 끝만 바꿈 → 체크인 유지 · 수정 순번 오름
    const admin = await login(server, "demo-admin")
    const kept = await api(server, "/api/reservations/rsv-seed-1", {
      method: "PATCH",
      token: admin,
      body: { startAt: toSeoulIso(at("09:20")), endAt: iso("10:45") },
    })
    expect(kept.body.reservation).toMatchObject({
      revision: 2,
      status: "inUse",
      checkIn: { by: "user" },
    })
    // 시작을 지금 뒤로 미룸 → 체크인을 지움 · 풀릴 시각은 새 시작 + 10분
    const moved = await api(server, "/api/reservations/rsv-seed-1", {
      method: "PATCH",
      token: admin,
      body: { startAt: iso("09:45"), endAt: iso("10:45") },
    })
    expect(moved.body.reservation).toMatchObject({
      revision: 3,
      status: "scheduled",
      checkIn: null,
    })
    await clock.advance(at("09:54:59") - clock.now())
    expect(await view(server, "rsv-seed-1")).toMatchObject({
      status: "awaitingCheckIn",
      releaseAt: iso("09:55"),
    })
    await clock.advance(at("09:55") - clock.now())
    expect(await view(server, "rsv-seed-1")).toMatchObject({
      status: "released",
      revision: 4,
    })
    // 풀림이 먼저 닿으면 체크인 409 RELEASED
    expect(
      await post(
        server,
        "/api/reservations/rsv-seed-1/check-in",
        await login(server, "demo-user")
      )
    ).toMatchObject({ status: 409, body: { code: "RELEASED" } })
    // 시드 회의실 C — 시작을 11:30으로 → 11:10에는 풀리지 않고 11:40에 풀림
    const admin2 = await login(server, "demo-admin")
    await api(server, "/api/reservations/rsv-seed-3", {
      method: "PATCH",
      token: admin2,
      body: { startAt: iso("11:30"), endAt: iso("12:00") },
    })
    await clock.advance(at("11:39:59") - clock.now())
    expect(store.reservations.get("rsv-seed-3")?.released).toBe(false)
    await clock.advance(at("11:40") - clock.now())
    expect(store.reservations.get("rsv-seed-3")?.released).toBe(true)
  })

  test("S-56 지금 끝내기 — 종료 = 서버 지금(초까지) · revision 오름 · 종료 작업이 그 자리에서 돎 · 시작 전 · 끝남 409 · 권한", async () => {
    const { server, clock } = await start()
    const store = server.world().store
    const user = await login(server, "demo-user")
    expect(
      await post(server, "/api/reservations/rsv-seed-3/finish", user)
    ).toMatchObject({ status: 409, body: { code: "NOT_STARTED" } })
    // 체크인 전(09:25:30.5)에 끝냄 — 일반 사용자 자기 예약
    await clock.advance(at("09:25:30") + 500 - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    const kiosk = await trialToken(server)
    expect(
      (await post(server, "/api/reservations/rsv-seed-1/finish", kiosk)).status
    ).toBe(403)
    const user2 = await login(server, "demo-user")
    expect(
      (await post(server, "/api/reservations/rsv-seed-4/finish", user2)).status
    ).toBe(403)
    const done = await post(
      server,
      "/api/reservations/rsv-seed-1/finish",
      user2
    )
    expect(done.status).toBe(200)
    expect(done.body.reservation).toMatchObject({
      endAt: "2026-12-17T09:25:30+09:00",
      revision: 2,
      status: "ended",
    })
    // 종료 작업이 응답 전에 돎 — 기록 · 끄기 명령(다음 예약 없음)
    const end = (done.body.reservation as View).automation?.at(-1)
    expect(end).toMatchObject({
      kind: "end",
      at: "2026-12-17T09:25:30+09:00",
    })
    expect(end?.commands.length).toBe(3)
    await waitFor(
      () => powers(server).every((p) => p === "off"),
      "회의실 A가 꺼짐"
    )
    // 남은 시간이 빈 칸 · 다시 끝내기 409 ENDED
    expect(
      await post(server, "/api/reservations/rsv-seed-1/finish", user2)
    ).toMatchObject({ status: 409, body: { code: "ENDED" } })
    // 풀림 작업 · 옛 종료 작업은 아무것도 안 함
    await clock.advance(at("10:21") - clock.now())
    expect(
      store.automationLog
        .filter((e) => e.reservationId === "rsv-seed-1")
        .map((e) => e.kind)
    ).toEqual(["start", "end"])
    // 키오스크는 그 키오스크에서 만든 예약을 끝냄(회의실 B — 시드는 09:30 끝)
    const kiosk2 = await trialToken(server)
    const k = await api(server, "/api/kiosk/reservations", {
      token: kiosk2,
      body: { minutes: 30 },
    })
    const kid = (k.body.reservation as { id: string }).id
    await clock.advance(60_000)
    const kd = await post(server, `/api/reservations/${kid}/finish`, kiosk2)
    expect(kd.status).toBe(200)
    expect(kd.body.reservation).toMatchObject({ status: "ended", mine: true })
  })

  test("S-58 예약 상태 칸 — 응답마다 서버 시계로(검토 모드 시계 건너뛰기 포함) · 목록 · 전체 상태 · 명령 응답 · 키오스크 예약에 같은 값", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    const statusIn = async (token: string) => {
      const list = await api(server, "/api/reservations", { token })
      const state = await api(server, "/api/state", { token })
      const pick = (rs: unknown) =>
        (rs as View[]).find((r) => r.id === "rsv-seed-2")
      return [pick(list.body.reservations), pick(state.body.reservations)]
    }
    const admin = await login(server, "demo-admin")
    const kiosk = await trialToken(server)
    // 뜬 때 진행 중인 시드(풀릴 시각이 뜬 때보다 앞 — 풀지 않음)는 inUse · 체크인 없음
    for (const v of [...(await statusIn(admin)), ...(await statusIn(kiosk))])
      expect(v).toMatchObject({ status: "inUse" })
    const seed1 = async () => view(server, "rsv-seed-1")
    expect(await seed1()).toMatchObject({ status: "scheduled", checkIn: null })
    // 시계 건너뛰기 — 09:21(시험 시계)
    await api(server, "/api/review/clock", { body: { shiftMs: 21 * 60_000 } })
    await server.idle()
    expect(await seed1()).toMatchObject({
      status: "awaitingCheckIn",
      releaseAt: iso("09:30"),
    })
    const admin2 = await login(server, "demo-admin")
    const checked = await post(
      server,
      "/api/reservations/rsv-seed-1/check-in",
      admin2
    )
    expect(checked.body.reservation).toMatchObject({ status: "inUse" })
    await api(server, "/api/review/clock", { body: { shiftMs: 81 * 60_000 } })
    await server.idle()
    expect(await seed1()).toMatchObject({ status: "ended" })
    const kiosk2 = await trialToken(server)
    const b = (
      (await api(server, "/api/reservations", { token: kiosk2 })).body
        .reservations as View[]
    ).find((r) => r.id === "rsv-seed-2")
    expect(b).toMatchObject({ status: "ended", checkedIn: false })
    expect(b && "checkIn" in b).toBe(false)
  })
})
